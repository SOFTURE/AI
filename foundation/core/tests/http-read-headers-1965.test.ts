// readHeaders on requestBytes and requestText: the allow-listed response headers come back on success and on every
// failure that had a response, with requestJson's rules; without the option the shapes stay as they were.
import { describe, expect, it } from "vitest";
import { requestBytes, requestText } from "@softure-ai/core";

const URL = "https://api.example.com/v1/files/7";
const BYTES = new Uint8Array([1, 2, 3, 4]);

function createFakeFetch(answer: () => Response | Promise<Response>) {
  let calls = 0;
  const fetch = (): Promise<Response> => {
    calls += 1;
    return Promise.resolve(answer());
  };
  return { fetch, getCalls: () => calls };
}

/** A body that sends one chunk and then breaks off. */
function createBrokenBody(): ReadableStream<Uint8Array> {
  let pulled = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      if (pulled === 1) controller.enqueue(new Uint8Array([1]));
      else controller.error(new Error(`socket closed for ${URL}`));
    },
  });
}

describe("requestBytes: readHeaders", () => {
  it("answers the requested headers next to the bytes, null for a missing one", async () => {
    const { fetch } = createFakeFetch(
      () => new Response(BYTES, { headers: { "content-type": "application/pdf", ETag: '"v7"', "set-cookie": "s=1" } }),
    );
    const result = await requestBytes({ fetch, url: URL, readHeaders: ["etag", "Last-Modified"] });
    expect(result).toEqual({
      ok: true,
      value: { bytes: BYTES, contentType: "application/pdf", headers: { etag: '"v7"', "Last-Modified": null } },
    });
    if (result.ok) {
      const lastModified: string | null = result.value.headers["Last-Modified"];
      expect(lastModified).toBeNull();
    }
  });

  it("carries the headers of a 403 that is a rate limit", async () => {
    const { fetch } = createFakeFetch(
      () => new Response("rate limited", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1766455200" } }),
    );
    const result = await requestBytes({ fetch, url: URL, readHeaders: ["x-ratelimit-remaining", "x-ratelimit-reset"] });
    expect(result).toEqual({
      ok: false,
      error: "core.http_refused",
      status: 403,
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1766455200" },
    });
  });

  it("keeps retryAfterSeconds on a 429 and adds the headers", async () => {
    const { fetch } = createFakeFetch(() => new Response(null, { status: 429, headers: { "retry-after": "30" } }));
    const result = await requestBytes({ fetch, url: URL, readHeaders: ["retry-after"] });
    expect(result).toEqual({ ok: false, error: "core.http_rate_limited", status: 429, retryAfterSeconds: 30, headers: { "retry-after": "30" } });
  });

  it("carries the headers of an answer larger than maxBytes", async () => {
    const { fetch } = createFakeFetch(() => new Response(BYTES, { headers: { etag: '"big"' } }));
    const result = await requestBytes({ fetch, url: URL, maxBytes: 2, readHeaders: ["etag"] });
    expect(result).toEqual({ ok: false, error: "core.http_too_large", status: 200, headers: { etag: '"big"' } });
  });

  it("carries the headers of a body that breaks off", async () => {
    const { fetch } = createFakeFetch(() => new Response(createBrokenBody(), { headers: { etag: '"half"' } }));
    const result = await requestBytes({ fetch, url: URL, readHeaders: ["etag"] });
    expect(result).toEqual({ ok: false, error: "core.http_unreachable", status: 200, headers: { etag: '"half"' } });
  });

  it("has no headers when no response arrived", async () => {
    const fetch = (): Promise<Response> => Promise.reject(new Error(`getaddrinfo ENOTFOUND ${URL}`));
    const result = await requestBytes({ fetch, url: URL, readHeaders: ["etag"] });
    expect(result).toEqual({ ok: false, error: "core.http_unreachable", status: null });
  });

  it("throws for an invalid header name before fetch is called", async () => {
    const { fetch, getCalls } = createFakeFetch(() => new Response(BYTES));
    await expect(requestBytes({ fetch, url: URL, method: "POST", body: { a: 1 }, readHeaders: ["bad name"] })).rejects.toThrow(
      new RangeError('requestBytes: readHeaders holds an invalid header name "bad name"'),
    );
    expect(getCalls()).toBe(0);
  });

  it("answers today's shapes without readHeaders", async () => {
    const { fetch } = createFakeFetch(() => new Response(BYTES, { headers: { etag: '"v7"' } }));
    expect(await requestBytes({ fetch, url: URL })).toEqual({ ok: true, value: { bytes: BYTES, contentType: null } });
    const refused = createFakeFetch(() => new Response(null, { status: 403, headers: { etag: '"v7"' } }));
    expect(await requestBytes({ fetch: refused.fetch, url: URL })).toEqual({ ok: false, error: "core.http_refused", status: 403 });
  });
});

describe("requestText: readHeaders", () => {
  it("answers the requested headers next to the text", async () => {
    const { fetch } = createFakeFetch(() => new Response("<p>hi</p>", { headers: { "content-type": "text/html", "last-modified": "Tue, 22 Dec 2026 10:00:00 GMT" } }));
    const result = await requestText({ fetch, url: URL, readHeaders: ["last-modified", "etag"] });
    expect(result).toEqual({
      ok: true,
      value: {
        text: "<p>hi</p>",
        url: URL,
        status: 200,
        contentType: "text/html",
        headers: { "last-modified": "Tue, 22 Dec 2026 10:00:00 GMT", etag: null },
      },
    });
  });

  it("carries the headers of a failure and of a body larger than maxBytes", async () => {
    const refused = createFakeFetch(() => new Response(null, { status: 403, headers: { "x-ratelimit-remaining": "0" } }));
    expect(await requestText({ fetch: refused.fetch, url: URL, readHeaders: ["x-ratelimit-remaining"] })).toEqual({
      ok: false,
      error: "core.http_refused",
      status: 403,
      headers: { "x-ratelimit-remaining": "0" },
    });
    const large = createFakeFetch(() => new Response("too long", { headers: { etag: '"t"' } }));
    expect(await requestText({ fetch: large.fetch, url: URL, maxBytes: 3, readHeaders: ["etag"] })).toEqual({
      ok: false,
      error: "core.http_too_large",
      status: 200,
      headers: { etag: '"t"' },
    });
  });

  it("keeps ok(null) for a missing page with notFoundAsNull", async () => {
    const { fetch } = createFakeFetch(() => new Response(null, { status: 404, headers: { etag: '"x"' } }));
    expect(await requestText({ fetch, url: URL, notFoundAsNull: true, readHeaders: ["etag"] })).toEqual({ ok: true, value: null });
  });

  it("throws for an invalid header name before fetch is called", async () => {
    const { fetch, getCalls } = createFakeFetch(() => new Response("x"));
    await expect(requestText({ fetch, url: URL, readHeaders: ["x:y"] })).rejects.toThrow(
      new RangeError('requestText: readHeaders holds an invalid header name "x:y"'),
    );
    expect(getCalls()).toBe(0);
  });
});
