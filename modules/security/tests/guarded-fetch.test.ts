// The guarded fetch against a fake server on loopback (the pinned path Node takes) and against a recorded fetch (the
// path Workers takes): the caller's headers and body go out, the body streams back, redirects are returned, and a
// host with an address that is not allowed is refused before anything is sent.
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { FetchFunction } from "@softure-ai/core";
import { createGuardedFetch, findHostReach, GuardedFetchError, type GuardedFetchSeam, type ResolveHost } from "@softure-ai/security/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface Received {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingMessage["headers"];
  readonly body: string;
}

let server: Server;
let port: number;
let received: Received[];
let reply: (response: ServerResponse) => void;

beforeEach(async () => {
  received = [];
  reply = (response) => response.writeHead(200, { "content-type": "text/plain" }).end("hello");
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      received.push({ method: request.method ?? "", url: request.url ?? "", headers: request.headers, body: Buffer.concat(chunks).toString() });
      reply(response);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  port = (server.address() as AddressInfo).port;
});

afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await once(server, "close");
});

function resolveTo(...addresses: string[]): ResolveHost {
  return (_host, _family, done) => {
    done(null, addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })));
  };
}

const unresolvable: ResolveHost = (host, _family, done) => {
  done(new Error(`getaddrinfo ENOTFOUND ${host}`), []);
};

/** Node's pinned path to the loopback server, which counts as the only allowed address. */
function loopbackFetch(seam: Partial<GuardedFetchSeam> = {}): FetchFunction {
  return createGuardedFetch(
    { allowHttp: true, allowedPorts: [port] },
    { pinLookup: true, isAllowedAddress: (address) => address === "127.0.0.1", resolveHost: resolveTo("127.0.0.1"), ...seam },
  );
}

function url(path: string): string {
  return `http://bucket.fictional-store.test:${port}${path}`;
}

async function rejection(promise: Promise<unknown>): Promise<GuardedFetchError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof GuardedFetchError)) throw new Error(`expected a GuardedFetchError, got ${String(error)}`);
  return error;
}

describe("createGuardedFetch on the pinned path", () => {
  it("sends the caller's headers and streams the body back", async () => {
    const answer = await loopbackFetch()(url("/notes?list-type=2"), { method: "GET", headers: { authorization: "AWS4-HMAC-SHA256 fictional", "x-amz-date": "20261130T080000Z" } });

    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("text/plain");
    expect(await answer.text()).toBe("hello");
    expect(received).toHaveLength(1);
    expect(received[0]?.url).toBe("/notes?list-type=2");
    expect(received[0]?.headers.authorization).toBe("AWS4-HMAC-SHA256 fictional");
    expect(received[0]?.headers["x-amz-date"]).toBe("20261130T080000Z");
  });

  it("sends a body with its length", async () => {
    await (await loopbackFetch()(url("/hook"), { method: "POST", headers: { "content-type": "application/json" }, body: '{"a":1}' })).text();

    expect(received[0]).toMatchObject({ method: "POST", body: '{"a":1}', headers: { "content-length": "7", "content-type": "application/json" } });
  });

  it("returns a redirect without following it", async () => {
    reply = (response) => response.writeHead(302, { location: "http://169.254.169.254/latest" }).end();

    const answer = await loopbackFetch()(url("/moved"), { method: "GET" });

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("http://169.254.169.254/latest");
    expect(received).toHaveLength(1);
  });

  it("answers a 204 with no body", async () => {
    reply = (response) => response.writeHead(204).end();

    const answer = await loopbackFetch()(url("/empty"), { method: "GET" });

    expect(answer.status).toBe(204);
    expect(answer.body).toBeNull();
  });

  it("checks the address in the socket's lookup, once per connection, and reuses the checked connection", async () => {
    const lookups: string[] = [];
    const counting: ResolveHost = (host, family, done) => {
      lookups.push(host);
      resolveTo("127.0.0.1")(host, family, done);
    };
    const guarded = loopbackFetch({ resolveHost: counting });

    await (await guarded(url("/a"), { method: "GET" })).text();
    await (await guarded(url("/b"), { method: "GET" })).text();

    expect(lookups).toEqual(["bucket.fictional-store.test"]);
    expect(received.map((entry) => entry.url)).toEqual(["/a", "/b"]);
  });

  it("refuses a host with an address that is not allowed, before sending anything", async () => {
    const error = await rejection(loopbackFetch({ resolveHost: resolveTo("127.0.0.1", "10.0.0.5") })(url("/a"), { method: "GET" }));

    expect(error.code).toBe("security.outbound_blocked");
    expect(received).toEqual([]);
  });

  it("fails a host that does not resolve", async () => {
    const error = await rejection(loopbackFetch({ resolveHost: unresolvable })(url("/a"), { method: "GET" }));

    expect(error.code).toBe("security.outbound_failed");
  });

  it("rejects with the signal's reason when the caller gives up", async () => {
    reply = () => undefined;

    const answer = loopbackFetch()(url("/slow"), { method: "GET", signal: AbortSignal.timeout(50) });

    await expect(answer).rejects.toMatchObject({ name: "TimeoutError" });
  });
});

describe("createGuardedFetch before any connection", () => {
  it.each([
    ["plain http without allowHttp", "http://bucket.fictional-store.test/a", "security.outbound_invalid_url"],
    ["credentials in the URL", "https://user:secret@bucket.fictional-store.test/a", "security.outbound_invalid_url"],
    ["a URL that does not parse", "https://", "security.outbound_invalid_url"],
    ["a port outside the allowed ones", "https://bucket.fictional-store.test:8443/a", "security.outbound_blocked"],
    ["a private IP literal", "https://10.0.0.5/a", "security.outbound_blocked"],
    ["a loopback IPv6 literal", "https://[::1]/a", "security.outbound_blocked"],
  ])("refuses %s", async (_case, target, code) => {
    const sent: string[] = [];
    const guarded = createGuardedFetch({}, { pinLookup: false, resolveHost: resolveTo("8.8.8.8"), fetch: (input) => (sent.push(input.toString()), Promise.resolve(new Response("ok"))) });

    expect((await rejection(guarded(target, { method: "GET" }))).code).toBe(code);
    expect(sent).toEqual([]);
  });
});

describe("createGuardedFetch with the check before the request (Workers)", () => {
  function recordingFetch(): { fetch: FetchFunction; sent: { url: string; redirect: RequestRedirect | undefined }[] } {
    const sent: { url: string; redirect: RequestRedirect | undefined }[] = [];
    return {
      sent,
      fetch: (input, init) => {
        sent.push({ url: input.toString(), redirect: init.redirect });
        return Promise.resolve(new Response("ok"));
      },
    };
  }

  it("sends a request to a public host without following redirects", async () => {
    const { fetch, sent } = recordingFetch();

    const answer = await createGuardedFetch({}, { pinLookup: false, fetch, resolveHost: resolveTo("8.8.8.8") })("https://bucket.fictional-store.test/a", { method: "GET" });

    expect(await answer.text()).toBe("ok");
    expect(sent).toEqual([{ url: "https://bucket.fictional-store.test/a", redirect: "manual" }]);
  });

  it.each([
    ["a private address", resolveTo("8.8.8.8", "192.168.1.10"), "security.outbound_blocked"],
    ["no address", unresolvable, "security.outbound_failed"],
  ])("refuses a host with %s before sending anything", async (_case, resolveHost, code) => {
    const { fetch, sent } = recordingFetch();

    const error = await rejection(createGuardedFetch({}, { pinLookup: false, fetch, resolveHost })("https://bucket.fictional-store.test/a", { method: "GET" }));

    expect(error.code).toBe(code);
    expect(sent).toEqual([]);
  });

  it("remembers a public host for a while, resolves a refused one on every request, and skips known public hosts", async () => {
    const { fetch } = recordingFetch();
    const lookups: string[] = [];
    let addresses = ["10.0.0.5"];
    let clock = 0;
    const resolveHost: ResolveHost = (host, family, done) => {
      lookups.push(host);
      resolveTo(...addresses)(host, family, done);
    };
    const guarded = createGuardedFetch(
      { rememberPublicHostMs: 1_000, knownPublicHosts: ["known.fictional-store.test"] },
      { pinLookup: false, fetch, resolveHost, now: () => clock },
    );

    await rejection(guarded("https://bucket.fictional-store.test/a", { method: "GET" }));
    addresses = ["8.8.8.8"];
    await guarded("https://bucket.fictional-store.test/a", { method: "GET" });
    await guarded("https://bucket.fictional-store.test/b", { method: "GET" });
    await guarded("https://known.fictional-store.test/c", { method: "GET" });
    clock = 1_000;
    await guarded("https://bucket.fictional-store.test/d", { method: "GET" });

    expect(lookups).toEqual(["bucket.fictional-store.test", "bucket.fictional-store.test", "bucket.fictional-store.test"]);
  });

  it("wraps a network failure and keeps an abort's reason", async () => {
    const failing = createGuardedFetch({}, { pinLookup: false, resolveHost: resolveTo("8.8.8.8"), fetch: () => Promise.reject(new TypeError("fetch failed")) });
    const error = await rejection(failing("https://bucket.fictional-store.test/a", { method: "GET" }));
    expect(error.code).toBe("security.outbound_failed");
    expect(error.cause).toBeInstanceOf(TypeError);

    const controller = new AbortController();
    controller.abort(new Error("caller gave up"));
    await expect(failing("https://bucket.fictional-store.test/a", { method: "GET", signal: controller.signal })).rejects.toThrow("caller gave up");
  });
});

describe("findHostReach", () => {
  it("is public only when every address is public", async () => {
    expect(await findHostReach("bucket.fictional-store.test", { resolveHost: resolveTo("8.8.8.8", "2606:4700::1") })).toBe("public");
    expect(await findHostReach("bucket.fictional-store.test", { resolveHost: resolveTo("8.8.8.8", "10.0.0.5") })).toBe("private");
    expect(await findHostReach("bucket.fictional-store.test", { resolveHost: resolveTo("169.254.169.254") })).toBe("private");
  });

  it("is unresolved when the name has no address", async () => {
    expect(await findHostReach("bucket.fictional-store.test", { resolveHost: unresolvable })).toBe("unresolved");
    expect(await findHostReach("bucket.fictional-store.test", { resolveHost: resolveTo() })).toBe("unresolved");
  });

  it("checks an IP literal as it is, without resolving it", async () => {
    expect(await findHostReach("[::1]", { resolveHost: unresolvable })).toBe("private");
    expect(await findHostReach("8.8.8.8", { resolveHost: unresolvable })).toBe("public");
  });
});
