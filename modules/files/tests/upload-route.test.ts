// The upload route: PUT chunks with Content-Range, HEAD and GET to resume, the browser page, one 404 for dead URLs,
// and the rate limit when the security module is on.
import { FILES_RATE_LIMIT_BUCKETS } from "@softure-ai/files";
import { createUpload, finalizeUpload, serveUpload, type FilesContext } from "@softure-ai/files/server";
import type { FilesLogFields, FilesLogger } from "@softure-ai/files";
import { headerIp, security } from "@softure-ai/security";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALICE, chunked, closeTestFiles, createTestFiles, HOUR_MS, type TestFiles } from "./support.js";

const CHUNK = 1024;
const CONTENT = "a".repeat(CHUNK) + "b".repeat(CHUNK / 2);

describe("the upload route", () => {
  let test: TestFiles;

  async function open(options: Parameters<typeof createTestFiles>[0] = {}): Promise<{ ctx: FilesContext; url: string; id: string }> {
    test = await createTestFiles({ ...options, files: { uploads: { chunkBytes: CHUNK }, ...options.files } });
    const created = await createUpload(test.ctx, { ownerId: ALICE, name: "clip <1>.mp4", contentType: "video/mp4", size: CONTENT.length });
    if (!created.ok) throw new Error(`setup: ${created.error}`);
    return { ctx: test.ctx, url: created.value.uploadUrl, id: created.value.uploadId };
  }

  function put(ctx: FilesContext, url: string, body: string, contentRange?: string): Promise<Response> {
    const headers: Record<string, string> = contentRange === undefined ? {} : { "content-range": contentRange };
    return serveUpload(ctx, new Request(url, { method: "PUT", headers, body }));
  }

  afterEach(closeTestFiles);

  it("takes chunks, answers what arrived in HEAD and GET, and the session finalizes", async () => {
    const { ctx, url, id } = await open();
    const second = await put(ctx, url, CONTENT.slice(CHUNK), `bytes ${String(CHUNK)}-${String(CONTENT.length - 1)}/${String(CONTENT.length)}`);
    expect(second.status).toBe(200);
    expect(second.headers.get("cache-control")).toBe("private, no-store");

    const head = await serveUpload(ctx, new Request(url, { method: "HEAD" }));
    expect(head.status).toBe(200);
    expect(Object.fromEntries([...head.headers].filter(([name]) => name.startsWith("upload-")))).toEqual({
      "upload-state": "open",
      "upload-size": String(CONTENT.length),
      "upload-chunk-size": String(CHUNK),
      "upload-received": `${String(CHUNK)}-${String(CONTENT.length - 1)}`,
      "upload-expires": new Date(test.clock.now().getTime() + 24 * HOUR_MS).toISOString(),
    });
    const status = (await (await serveUpload(ctx, new Request(url))).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ uploadId: id, missingChunks: [0], receivedBytes: CHUNK / 2, state: "open" });

    const first = await put(ctx, url, CONTENT.slice(0, CHUNK), `bytes 0-${String(CHUNK - 1)}/${String(CONTENT.length)}`);
    expect(((await first.json()) as Record<string, unknown>).state).toBe("complete");
    const finalized = await finalizeUpload(ctx, id);
    expect(finalized.ok && finalized.value.size).toBe(CONTENT.length);
    expect((await put(ctx, url, CONTENT.slice(0, CHUNK), `bytes 0-${String(CHUNK - 1)}/${String(CONTENT.length)}`)).status).toBe(404);
  });

  it("refuses a malformed range, a range that is not a chunk and a body of the wrong length", async () => {
    const { ctx, url } = await open();
    expect((await put(ctx, url, "x", "bytes=0-0")).status).toBe(416);
    expect((await put(ctx, url, CONTENT, undefined)).status).toBe(416);
    expect((await put(ctx, url, "x".repeat(10), `bytes 0-9/${String(CONTENT.length)}`)).status).toBe(416);
    const wrong = await put(ctx, url, "x".repeat(10), `bytes 0-${String(CHUNK - 1)}/${String(CONTENT.length)}`);
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: "files.chunk_length_mismatch" });
  });

  it("answers one 404 for a forged, expired or unknown URL, and 405 for other methods", async () => {
    const { ctx, url } = await open();
    const forged = url.replace(/.{4}$/, "AAAA");
    for (const target of [forged, `${url}/extra`, url.replace("/u/", "/f/")]) {
      expect((await serveUpload(ctx, new Request(target))).status).toBe(404);
    }
    expect((await serveUpload(ctx, new Request(url, { method: "DELETE" }))).status).toBe(405);
    test.clock.advance(24 * HOUR_MS);
    expect((await serveUpload(ctx, new Request(url))).status).toBe(404);
  });

  it("serves the browser page with a nonce CSP and escaped copy", async () => {
    const { ctx, url } = await open();
    const page = await serveUpload(ctx, new Request(url, { headers: { accept: "text/html,application/xhtml+xml" } }));
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const csp = page.headers.get("content-security-policy") ?? "";
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeDefined();
    const html = await page.text();
    expect(html).toContain(`<script nonce="${nonce ?? ""}">`);
    expect(html).toContain("clip &#60;1&#62;.mp4");
    expect(html).toContain("Upload a file");
  });

  it("counts requests in the security bucket and answers 429 past the limit", async () => {
    const limited = security({ clientIp: headerIp("x-real-ip"), buckets: { "files-upload": { ...FILES_RATE_LIMIT_BUCKETS["files-upload"], limit: 2 } } });
    const { ctx, url } = await open({ extraModules: [limited] });
    expect((await serveUpload(ctx, new Request(url, { method: "HEAD" }))).status).toBe(200);
    expect((await serveUpload(ctx, new Request(url, { method: "HEAD" }))).status).toBe(200);
    const refused = await serveUpload(ctx, new Request(url, { method: "HEAD" }));
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("throws a setup error when the security module lacks the bucket", async () => {
    const { ctx, url } = await open({ extraModules: [security({ clientIp: headerIp("x-real-ip"), buckets: { other: { limit: 1, windowMinutes: 1 } } })] });
    await expect(serveUpload(ctx, new Request(url))).rejects.toThrow(/FILES_RATE_LIMIT_BUCKETS/);
  });

  it("streams a request body chunk by chunk", async () => {
    const { ctx, url } = await open();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        for await (const part of chunked(CONTENT.slice(0, CHUNK), 100)) controller.enqueue(part);
        controller.close();
      },
    });
    const request = new Request(url, { method: "PUT", headers: { "content-range": `bytes 0-${String(CHUNK - 1)}/${String(CONTENT.length)}` }, body, duplex: "half" } as RequestInit);
    expect((await serveUpload(ctx, request)).status).toBe(200);
  });

  describe("a chunk the server cannot take", () => {
    type Line = { level: "info" | "warn" | "error"; message: string; fields: FilesLogFields | undefined };

    function captureLogger(): { logger: FilesLogger; lines: Line[] } {
      const lines: Line[] = [];
      const logger: FilesLogger = {
        info: (message, fields) => lines.push({ level: "info", message, fields }),
        warn: (message, fields) => lines.push({ level: "warn", message, fields }),
        error: (message, fields) => lines.push({ level: "error", message, fields }),
      };
      return { logger, lines };
    }

    const SECOND = `bytes ${String(CHUNK)}-${String(CONTENT.length - 1)}/${String(CONTENT.length)}`;

    function failingBody(error: Error, onFail: () => void = () => undefined): ReadableStream<Uint8Array> {
      let sent = false;
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!sent) {
            sent = true;
            controller.enqueue(Buffer.from("b".repeat(10)));
            return;
          }
          onFail();
          controller.error(error);
        },
      });
    }

    function putStream(url: string, body: ReadableStream<Uint8Array>, signal?: AbortSignal): Request {
      return new Request(url, { method: "PUT", headers: { "content-range": SECOND }, body, duplex: "half", ...(signal === undefined ? {} : { signal }) } as RequestInit);
    }

    it("answers 507 files.storage_full on a full disk and logs one ERROR line naming the upload and chunk", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url, id } = await open({ files: { logger } });
      const full = Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" });
      test.storage.put = () => Promise.reject(full);

      const answer = await put(ctx, url, CONTENT.slice(CHUNK), SECOND);

      expect(answer.status).toBe(507);
      expect(await answer.json()).toEqual({ error: "files.storage_full" });
      expect(answer.headers.get("cache-control")).toBe("private, no-store");
      expect(lines).toEqual([
        {
          level: "error",
          message: "upload chunk refused: the storage is full",
          fields: { operation: "upload.put_chunk", uploadId: id, chunkStart: CHUNK, code: "files.storage_full", "http.response.status_code": 507, error: full },
        },
      ]);
    });

    it("reads a full disk from the error's text when it has no code", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url } = await open({ files: { logger } });
      test.storage.put = () => Promise.reject(new Error("write failed: No space left on device"));
      expect((await put(ctx, url, CONTENT.slice(CHUNK), SECOND)).status).toBe(507);
      expect(lines.map((line) => line.fields?.code)).toEqual(["files.storage_full"]);
    });

    it("answers 499 files.request_aborted for a body the client cut and logs one INFO line", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url, id } = await open({ files: { logger } });
      const cut = Object.assign(new Error("aborted"), { code: "ECONNRESET" });

      const answer = await serveUpload(ctx, putStream(url, failingBody(cut)));

      expect(answer.status).toBe(499);
      expect(await answer.json()).toEqual({ error: "files.request_aborted" });
      expect(lines).toEqual([
        {
          level: "info",
          message: "upload chunk aborted by the client",
          fields: { operation: "upload.put_chunk", uploadId: id, chunkStart: CHUNK, code: "files.request_aborted", "http.response.status_code": 499, error: cut },
        },
      ]);
      const status = (await (await serveUpload(ctx, new Request(url))).json()) as Record<string, unknown>;
      expect(status).toMatchObject({ missingChunks: [0, 1], receivedBytes: 0 });
    });

    it.each([
      ["an AbortError", Object.assign(new Error("The operation was aborted"), { name: "AbortError" })],
      ["Next's ResponseAborted", Object.assign(new Error("closed"), { name: "ResponseAborted" })],
      ["a premature close", Object.assign(new Error("Premature close"), { code: "ERR_STREAM_PREMATURE_CLOSE" })],
      ["a closed destination", new Error("The destination stream closed early.")],
    ])("counts %s as a client abort", async (_name, cut) => {
      const { logger, lines } = captureLogger();
      const { ctx, url } = await open({ files: { logger } });
      expect((await serveUpload(ctx, putStream(url, failingBody(cut)))).status).toBe(499);
      expect(lines.map((line) => line.level)).toEqual(["info"]);
    });

    it("counts any body failure as an abort once the request's signal fired", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url } = await open({ files: { logger } });
      const client = new AbortController();
      const answer = await serveUpload(ctx, putStream(url, failingBody(new Error("socket hang up"), () => client.abort()), client.signal));
      expect(answer.status).toBe(499);
      expect(lines.map((line) => [line.level, line.fields?.code])).toEqual([["info", "files.request_aborted"]]);
    });

    it("answers 500 files.storage_failed for any other fault and logs one ERROR line with the cause", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url, id } = await open({ files: { logger } });
      test.storage.setFailing(true);

      const answer = await put(ctx, url, CONTENT.slice(0, CHUNK), `bytes 0-${String(CHUNK - 1)}/${String(CONTENT.length)}`);

      expect(answer.status).toBe(500);
      expect(await answer.json()).toEqual({ error: "files.storage_failed" });
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        level: "error",
        message: "upload request failed",
        fields: { operation: "upload.put_chunk", uploadId: id, chunkStart: 0, code: "files.storage_failed", "http.response.status_code": 500 },
      });
      expect((lines[0]?.fields?.error as Error).message).toBe("memory storage: put failed (setFailing)");
    });

    it("names chunk 0 for a whole-file body without a range", async () => {
      const { logger, lines } = captureLogger();
      test = await createTestFiles({ files: { logger, uploads: { chunkBytes: CHUNK } } });
      const created = await createUpload(test.ctx, { ownerId: ALICE, name: "small.mp4", contentType: "video/mp4", size: 10 });
      if (!created.ok) throw new Error(`setup: ${created.error}`);
      test.storage.setFailing(true);
      expect((await put(test.ctx, created.value.uploadUrl, "x".repeat(10))).status).toBe(500);
      expect(lines[0]?.fields).toMatchObject({ chunkStart: 0 });
    });

    it("answers 500 for a status read that fails, logged without a chunk", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url, id } = await open({ files: { logger } });
      const down = new Error("database down");
      const broken = { ...ctx, db: { select: () => { throw down; } } } as unknown as FilesContext;

      for (const method of ["GET", "HEAD"]) {
        expect((await serveUpload(broken, new Request(url, { method }))).status).toBe(500);
      }

      expect(lines).toEqual([
        { level: "error", message: "upload request failed", fields: { operation: "upload.read_status", uploadId: id, code: "files.storage_failed", "http.response.status_code": 500, error: down } },
        { level: "error", message: "upload request failed", fields: { operation: "upload.read_status", uploadId: id, code: "files.storage_failed", "http.response.status_code": 500, error: down } },
      ]);
    });

    it("never logs the upload URL or its signature", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url } = await open({ files: { logger } });
      test.storage.setFailing(true);
      await put(ctx, url, CONTENT.slice(CHUNK), SECOND);
      const signature = url.split(".").at(-1) ?? "";
      expect(signature.length).toBeGreaterThan(20);
      expect(JSON.stringify(lines.map((line) => ({ ...line, fields: { ...line.fields, error: undefined } })))).not.toContain(signature);
      expect(JSON.stringify(lines)).not.toContain("/u/");
    });

    it("writes one console line without a logger, the error reduced to its label", async () => {
      const { ctx, url, id } = await open();
      test.storage.setFailing(true);
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        expect((await put(ctx, url, CONTENT.slice(CHUNK), SECOND)).status).toBe(500);
        expect(errors.mock.calls).toEqual([
          [`@softure-ai/files: upload request failed operation=upload.put_chunk uploadId=${id} chunkStart=1024 code=files.storage_failed http.response.status_code=500 error=Error`],
        ]);
      } finally {
        errors.mockRestore();
      }
    });

    it("logs a URL that cannot be checked through the logger, still answering 404", async () => {
      const { logger, lines } = captureLogger();
      const { ctx, url } = await open({ files: { logger } });
      const unkeyed = { ...ctx, env: {} };
      expect((await serveUpload(unkeyed, new Request(url))).status).toBe(404);
      expect(lines).toEqual([{ level: "error", message: "an upload URL could not be checked", fields: { operation: "upload.verify_url", code: "files.link_key_missing" } }]);
    });
  });
});
