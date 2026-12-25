import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A test can hold back the open of every write stream, as a loaded machine does, to show that a refused download
// waits for its part file before cleaning up.
const slowOpen = vi.hoisted(() => ({ delayMs: 0 }));
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const open = (...args: Parameters<typeof fs.open>): void => {
    setTimeout(() => {
      fs.open(...args);
    }, slowOpen.delayMs);
  };
  return {
    ...fs,
    createWriteStream: (path: Parameters<typeof fs.createWriteStream>[0]) =>
      fs.createWriteStream(path, { fs: { open, write: fs.write, writev: fs.writev, close: fs.close } }),
  };
});

import { createPinnedFetch, downloadClip, MAX_DOWNLOAD_REDIRECTS, type ClipDownloadOptions } from "./download.js";

const PUBLIC_HOSTS: Record<string, string[]> = { "cdn.example.com": ["93.184.215.14"], "mirror.example.com": ["2606:4700::6810:84e5"] };

/** A fake `fetch` answering by URL; records every URL it was asked for. */
function createFetch(answer: (url: string, init: RequestInit) => Response | Promise<Response>): { fetch: typeof globalThis.fetch; urls: string[] } {
  const urls: string[] = [];
  const fetch = ((input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : input.toString();
    urls.push(url);
    return Promise.resolve(answer(url, init));
  }) as typeof globalThis.fetch;
  return { fetch, urls };
}

function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

describe("downloadClip", () => {
  let dir: string;
  let file: string;
  let lines: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "clip-download-"));
    file = join(dir, "sources", "clip.mp4");
    lines = [];
  });

  afterEach(() => {
    slowOpen.delayMs = 0;
    rmSync(dir, { recursive: true, force: true });
  });

  function options(changes: Partial<ClipDownloadOptions>): ClipDownloadOptions {
    return {
      log: (line) => lines.push(line),
      resolveHost: (hostname) => Promise.resolve(PUBLIC_HOSTS[hostname] ?? ["10.0.0.7"]),
      ...changes,
    };
  }

  it("downloads a file from a public host into the folder", async () => {
    const { fetch, urls } = createFetch(() => new Response("clip bytes"));
    expect(await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }))).toEqual({ ok: true, value: file });
    expect(readFileSync(file, "utf8")).toBe("clip bytes");
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4"]);
    expect(readdirSync(join(dir, "sources"))).toEqual(["clip.mp4"]);
  });

  it("asks the transport not to follow redirects itself", async () => {
    const inits: RequestInit[] = [];
    const { fetch } = createFetch((_, init) => {
      inits.push(init);
      return new Response("clip bytes");
    });
    await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(inits[0]?.redirect).toBe("manual");
  });

  it("follows a redirect to another public host", async () => {
    const { fetch, urls } = createFetch((url) => (url.includes("cdn.") ? redirect("https://mirror.example.com/talk.mp4", 301) : new Response("moved bytes")));
    expect(await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }))).toEqual({ ok: true, value: file });
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4", "https://mirror.example.com/talk.mp4"]);
    expect(readFileSync(file, "utf8")).toBe("moved bytes");
  });

  it("refuses a redirect to a link-local address and never fetches it", async () => {
    const { fetch, urls } = createFetch(() => redirect("https://169.254.169.254/latest/"));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({
      ok: false,
      error: "downloading https://cdn.example.com/talk.mp4: https://169.254.169.254/latest/ is not a public address",
      failure: { kind: "input" },
    });
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4"]);
    expect(existsSync(file)).toBe(false);
  });

  it("refuses a host name with a private address before any request", async () => {
    const { fetch, urls } = createFetch(() => new Response("secret"));
    const result = await downloadClip("http://intranet.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({
      ok: false,
      error: "downloading http://intranet.example.com/talk.mp4: intranet.example.com resolves to an address that is not public",
      failure: { kind: "input" },
    });
    expect(urls).toEqual([]);
  });

  it("refuses a host when any one of its addresses is not public", async () => {
    const { fetch, urls } = createFetch(() => new Response("bytes"));
    const resolveHost = () => Promise.resolve(["93.184.215.14", "127.0.0.1"]);
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, resolveHost }));
    expect(result.ok ? null : result.failure).toEqual({ kind: "input" });
    expect(urls).toEqual([]);
  });

  it("refuses an IPv6 loopback literal", async () => {
    const { fetch, urls } = createFetch(() => new Response("bytes"));
    const result = await downloadClip("http://[::1]:8080/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading http://[::1]:8080/talk.mp4: http://[::1]:8080/talk.mp4 is not a public address", failure: { kind: "input" } });
    expect(urls).toEqual([]);
  });

  it("refuses a redirect to a scheme other than http or https", async () => {
    const { fetch, urls } = createFetch(() => redirect("file:///etc/hosts"));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: file:///etc/hosts is not an http or https URL without credentials", failure: { kind: "input" } });
    expect(urls).toHaveLength(1);
  });

  it("refuses a redirect from https to http before requesting it (issue #1876)", async () => {
    const { fetch, urls } = createFetch(() => redirect("http://mirror.example.com/talk.mp4"));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: http://mirror.example.com/talk.mp4 leaves https for http", failure: { kind: "input" } });
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4"]);
  });

  it("refuses a URL with credentials", async () => {
    const { fetch, urls } = createFetch(() => new Response("bytes"));
    const result = await downloadClip("https://user:pass@cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result.ok ? null : result.failure).toEqual({ kind: "input" });
    expect(urls).toEqual([]);
  });

  it(`stops after ${String(MAX_DOWNLOAD_REDIRECTS)} redirects`, async () => {
    let hop = 0;
    const { fetch, urls } = createFetch(() => redirect(`https://cdn.example.com/hop-${String(++hop)}`));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: `downloading https://cdn.example.com/talk.mp4: more than ${String(MAX_DOWNLOAD_REDIRECTS)} redirects`, failure: { kind: "input" } });
    expect(urls).toHaveLength(MAX_DOWNLOAD_REDIRECTS + 1);
  });

  it("refuses a redirect without a location", async () => {
    const { fetch } = createFetch(() => new Response(null, { status: 302 }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the server answered 302 without a location", failure: { kind: "process" } });
  });

  it("reports an answer that is not a success", async () => {
    const { fetch } = createFetch(() => new Response("gone", { status: 404 }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the server answered 404", failure: { kind: "process" } });
  });

  it("refuses a declared length over the cap before reading the body", async () => {
    let isPulled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        isPulled = true;
        controller.enqueue(new Uint8Array(4));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const { fetch } = createFetch(() => new Response(body, { headers: { "content-length": "11" } }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, maxBytes: 10 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the file is larger than 10 bytes", failure: { kind: "input" } });
    expect(isPulled).toBe(false);
  });

  it("stops a streamed body at the cap without reading the rest or leaving a file", async () => {
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(4));
      },
    });
    const { fetch } = createFetch(() => new Response(body));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, maxBytes: 10 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the file is larger than 10 bytes", failure: { kind: "input" } });
    expect(pulls).toBeLessThan(10);
    expect(readdirSync(join(dir, "sources"))).toEqual([]);
  });

  it("leaves no part file when the first chunk already passes the cap", async () => {
    // The write stream opens its file asynchronously; a refusal before that open finished used to reject at once, so
    // the part file appeared after the cleanup (#2061).
    slowOpen.delayMs = 30;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(11));
        controller.close();
      },
    });
    const { fetch } = createFetch(() => new Response(body));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, maxBytes: 10 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the file is larger than 10 bytes", failure: { kind: "input" } });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(readdirSync(join(dir, "sources"))).toEqual([]);
  });

  it("gives up on a body that never ends after the time limit", async () => {
    const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(1)); } });
    const { fetch } = createFetch((_, init) => {
      init.signal?.addEventListener("abort", () => {
        void body.cancel().catch(() => undefined);
      });
      return new Response(body);
    });
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, timeoutMs: 50 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: no whole file within 0.05 s", failure: { kind: "process" } });
    expect(readdirSync(join(dir, "sources"))).toEqual([]);
  });

  it("gives up on a server that never answers after the time limit", async () => {
    const { fetch } = createFetch((_, init) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => { reject(init.signal?.reason as Error); });
    }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, timeoutMs: 50 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: no whole file within 0.05 s", failure: { kind: "process" } });
  });

  it("rejects with the caller's reason when the caller aborts", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped by the caller");
    const { fetch } = createFetch((_, init) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => { reject(init.signal?.reason as Error); });
      controller.abort(reason);
    }));
    await expect(downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, signal: controller.signal }))).rejects.toBe(reason);
  });
});

describe("downloadClip with its own transport", () => {
  let dir: string;
  let server: Server;
  let port: number;
  let requests: string[];

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "clip-download-pinned-"));
    requests = [];
    server = createServer((request, response) => {
      requests.push(request.url ?? "");
      if (request.url === "/moved") {
        response.writeHead(302, { location: "/clip.mp4" }).end();
      } else if (request.url === "/empty") {
        response.writeHead(204).end();
      } else if (request.url === "/hang") {
        response.writeHead(200).write("first bytes");
      } else {
        response.end("local bytes");
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => { resolve(); }));
    rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a host whose address turns private between the check and the connection, and sends nothing", async () => {
    let lookups = 0;
    const resolveHost = (): Promise<string[]> => Promise.resolve(++lookups === 1 ? ["93.184.215.14"] : ["127.0.0.1"]);
    const url = `http://rebind.test:${String(port)}/clip.mp4`;
    const result = await downloadClip(url, join(dir, "clip.mp4"), { log: () => undefined, resolveHost });
    expect(result).toEqual({ ok: false, error: `downloading ${url}: rebind.test resolves to an address that is not public`, failure: { kind: "input" } });
    expect(lookups).toBe(2);
    expect(requests).toEqual([]);
  });

  describe("createPinnedFetch", () => {
    const resolveHost = (): Promise<string[]> => Promise.resolve(["127.0.0.1"]);
    const send = (): typeof globalThis.fetch => createPinnedFetch({ resolveHost, isAllowedAddress: () => true });
    const at = (path: string): string => `http://local.test:${String(port)}${path}`;

    it("answers the body of the address the lookup allowed", async () => {
      const response = await send()(at("/clip.mp4"), { redirect: "manual" });
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("local bytes");
    });

    it("answers a redirect as it is", async () => {
      const response = await send()(at("/moved"), { redirect: "manual" });
      expect([response.status, response.headers.get("location")]).toEqual([302, "/clip.mp4"]);
      expect(requests).toEqual(["/moved"]);
    });

    it("answers a status without a body", async () => {
      const response = await send()(at("/empty"), { redirect: "manual" });
      expect([response.status, response.body]).toEqual([204, null]);
    });

    it("rejects with the signal's reason on an abort", async () => {
      const controller = new AbortController();
      const reason = new Error("stop");
      const response = await send()(at("/hang"), { redirect: "manual", signal: controller.signal });
      const reading = response.text();
      controller.abort(reason);
      await expect(reading).rejects.toBe(reason);
    });
  });
});
