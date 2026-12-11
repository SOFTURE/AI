// sendUpload over a real socket through a slow, far-away link (the shape of a phone on a distant mobile network):
// a long round trip, a thin rate per request, a reverse proxy that cuts a body still arriving after its read timeout,
// connections dropped halfway, requests never answered, and a page that stops in the middle and resumes. Every case checks that the stored
// file is byte for byte the one sent.
import { sendUpload, type UploadProgress } from "@softure-ai/files/client";
import { createUpload, finalizeUpload, getUpload, openFile, serveUpload, type FilesContext } from "@softure-ai/files/server";
import { startSlowLink, type SlowLink, type SlowLinkOptions } from "@softure-ai/files/testing";
import { createHash, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { ALICE, closeTestFiles, createTestFiles } from "./support.js";

const KIB = 1024;
/** The link: 600 ms round trips, 64 KiB/s per request, a body cut after 1 s (time scaled down from a 60 s timeout). */
const PHONE_LINK = { roundTripMs: 600, bytesPerSecond: 64 * KIB, readTimeoutMs: 1000 } as const;
/** A chunk that crosses the link in a quarter of its read timeout. */
const SMALL_CHUNK = 16 * KIB;
const QUICK_RETRIES = [20, 20, 20] as const;

interface Opened {
  readonly ctx: FilesContext;
  readonly id: string;
  readonly url: string;
  readonly content: Uint8Array<ArrayBuffer>;
  readonly link: SlowLink;
}

describe("sendUpload over a slow, far-away link", () => {
  let link: SlowLink | null = null;

  afterEach(async () => {
    await link?.close();
    link = null;
    await closeTestFiles();
  });

  async function open(input: { chunkBytes: number; size: number; link: Omit<SlowLinkOptions, "handle"> }): Promise<Opened> {
    const test = await createTestFiles({ files: { uploads: { chunkBytes: input.chunkBytes } } });
    const content = new Uint8Array(input.size);
    content.set(randomBytes(input.size));
    const created = await createUpload(test.ctx, { ownerId: ALICE, name: "clip.mov", contentType: "video/quicktime", size: content.length });
    if (!created.ok) throw new Error(`setup: ${created.error}`);
    const ctx = test.ctx;
    link = await startSlowLink({ ...input.link, handle: (request) => serveUpload(ctx, request) });
    return { ctx, id: created.value.uploadId, url: link.through(created.value.uploadUrl), content, link };
  }

  async function readStored(ctx: FilesContext, id: string): Promise<string> {
    const finalized = await finalizeUpload(ctx, id);
    if (!finalized.ok) throw new Error(`finalize: ${finalized.error}`);
    const opened = await openFile(ctx, finalized.value.id);
    if (!opened.ok) throw new Error(`open: ${opened.error}`);
    return sha256(new Uint8Array(await new Response(opened.value.body).arrayBuffer()));
  }

  it("carries a file whole with chunks in parallel, none cut by the read timeout", async () => {
    const { ctx, id, url, content, link: slow } = await open({ chunkBytes: SMALL_CHUNK, size: 10 * SMALL_CHUNK + 123, link: PHONE_LINK });

    const result = await sendUpload(new Blob([content]), { uploadUrl: url, concurrency: 6, retryDelaysMs: QUICK_RETRIES });

    expect(result).toEqual({ ok: true, value: { sentBytes: content.length, totalBytes: content.length } });
    expect(await readStored(ctx, id)).toBe(sha256(content));
    expect(slow.stats).toMatchObject({ puts: 11, timedOut: 0, dropped: 0, abandoned: 0 });
    expect(slow.stats.mostInFlight).toBe(6);
  });

  it("cannot carry a chunk that needs longer than the read timeout, however often it retries (the 4 MiB chunk on a phone)", async () => {
    const bigChunk = 128 * KIB; // 2 s at 64 KiB/s against a 1 s read timeout
    const { ctx, id, url, content, link: slow } = await open({ chunkBytes: bigChunk, size: bigChunk, link: PHONE_LINK });

    const result = await sendUpload(new Blob([content]), { uploadUrl: url, retryDelaysMs: [20, 20] });

    expect(result).toEqual({ ok: false, error: "files.network" });
    expect(slow.stats).toMatchObject({ puts: 3, timedOut: 3 });
    expect((await getUpload(ctx, id))?.receivedBytes).toBe(0);
  });

  it("retries the chunks whose connection dropped halfway and the file still arrives whole", async () => {
    const { ctx, id, url, content, link: slow } = await open({
      chunkBytes: SMALL_CHUNK,
      size: 8 * SMALL_CHUNK,
      link: { ...PHONE_LINK, dropPuts: [2, 5, 6] },
    });

    const result = await sendUpload(new Blob([content]), { uploadUrl: url, concurrency: 6, retryDelaysMs: QUICK_RETRIES });

    expect(result.ok).toBe(true);
    expect(await readStored(ctx, id)).toBe(sha256(content));
    expect(slow.stats).toMatchObject({ puts: 11, dropped: 3, timedOut: 0 });
  });

  it("answers files.network once a dropped link outlasts the retries, keeping what arrived for the next send", async () => {
    const { ctx, id, url, content, link: slow } = await open({
      chunkBytes: SMALL_CHUNK,
      size: 3 * SMALL_CHUNK,
      link: { ...PHONE_LINK, dropPuts: [2, 3, 4] },
    });

    const cut = await sendUpload(new Blob([content]), { uploadUrl: url, retryDelaysMs: [20, 20] });
    expect(cut).toEqual({ ok: false, error: "files.network" });
    expect((await getUpload(ctx, id))?.receivedBytes).toBe(SMALL_CHUNK);

    const resumed = await sendUpload(new Blob([content]), { uploadUrl: url, retryDelaysMs: QUICK_RETRIES });
    expect(resumed.ok).toBe(true);
    expect(await readStored(ctx, id)).toBe(sha256(content));
    expect(slow.stats.puts).toBe(6);
  });

  it("waits forever on a chunk the link never answers when there is no requestTimeoutMs (a suspended phone page)", async () => {
    const { url, content, link: slow } = await open({ chunkBytes: SMALL_CHUNK, size: 2 * SMALL_CHUNK, link: { ...PHONE_LINK, stallPuts: [1] } });
    const stop = new AbortController();

    const sending = sendUpload(new Blob([content]), { uploadUrl: url, signal: stop.signal, retryDelaysMs: QUICK_RETRIES });
    const first = await Promise.race([sending, new Promise((resolve) => setTimeout(() => resolve("still waiting"), 3 * PHONE_LINK.readTimeoutMs))]);

    expect(first).toBe("still waiting");
    expect(slow.stats).toMatchObject({ puts: 1, stalled: 1 });
    stop.abort();
    expect(await sending).toEqual({ ok: false, error: "files.upload_aborted" });
  });

  it("gives up the chunks the link never answers after requestTimeoutMs, sends them again and the file arrives whole", async () => {
    const { ctx, id, url, content, link: slow } = await open({
      chunkBytes: SMALL_CHUNK,
      size: 10 * SMALL_CHUNK + 77,
      link: { ...PHONE_LINK, stallPuts: [2, 5] },
    });

    const result = await sendUpload(new Blob([content]), {
      uploadUrl: url,
      concurrency: 6,
      retryDelaysMs: QUICK_RETRIES,
      requestTimeoutMs: 2 * PHONE_LINK.readTimeoutMs,
    });

    expect(result).toEqual({ ok: true, value: { sentBytes: content.length, totalBytes: content.length } });
    expect(await readStored(ctx, id)).toBe(sha256(content));
    expect(slow.stats).toMatchObject({ puts: 13, stalled: 2, timedOut: 0, dropped: 0 });
  });

  it("lowers the chunks in flight on a thin shared uplink, where a fixed six never get a chunk through", async () => {
    // 256 KiB/s for the whole link: one 32 KiB chunk crosses in 125 ms, six at once need 750 ms each, past the 400 ms
    // read timeout (time scaled down from a 60 s timeout), so every one of them is cut.
    const thin = { roundTripMs: 100, linkBytesPerSecond: 256 * KIB, readTimeoutMs: 400 } as const;
    const chunk = 32 * KIB;
    const fixed = await open({ chunkBytes: chunk, size: 12 * chunk + 77, link: thin });
    const stalled = await sendUpload(new Blob([fixed.content]), { uploadUrl: fixed.url, concurrency: 6, retryDelaysMs: QUICK_RETRIES });
    expect(stalled).toEqual({ ok: false, error: "files.network" });
    expect(fixed.link.stats.timedOut).toBeGreaterThanOrEqual(6);
    await fixed.link.close();
    link = null;
    await closeTestFiles();

    const { ctx, id, url, content, link: slow } = await open({ chunkBytes: chunk, size: 12 * chunk + 77, link: thin });
    const limits: number[] = [];
    const result = await sendUpload(new Blob([content]), {
      uploadUrl: url,
      concurrency: 6,
      adaptConcurrency: true,
      retryDelaysMs: QUICK_RETRIES,
      onConcurrency: (limit) => limits.push(limit),
    });

    expect(result).toEqual({ ok: true, value: { sentBytes: content.length, totalBytes: content.length } });
    expect(limits[0]).toBe(3);
    expect(Math.min(...limits)).toBe(1);
    expect(slow.stats.timedOut).toBeGreaterThan(0);
    expect(await readStored(ctx, id)).toBe(sha256(content));
  });

  it("stops when the page is suspended mid-send and a new send carries only the missing chunks", async () => {
    const { ctx, id, url, content, link: slow } = await open({ chunkBytes: SMALL_CHUNK, size: 12 * SMALL_CHUNK, link: PHONE_LINK });
    const stop = new AbortController();
    const seen: UploadProgress[] = [];

    const stopped = await sendUpload(new Blob([content]), {
      uploadUrl: url,
      concurrency: 3,
      signal: stop.signal,
      onProgress: (progress) => {
        seen.push(progress);
        if (seen.length === 4) stop.abort();
      },
    });
    expect(stopped).toEqual({ ok: false, error: "files.upload_aborted" });
    // Let the link notice the abandoned bodies before counting what the session holds.
    await new Promise((resolve) => setTimeout(resolve, PHONE_LINK.roundTripMs));
    const held = (await getUpload(ctx, id))?.receivedBytes ?? 0;
    expect(held).toBeGreaterThanOrEqual(3 * SMALL_CHUNK);
    expect(held).toBeLessThan(content.length);
    const putsBefore = slow.stats.puts;

    const resumed = await sendUpload(new Blob([content]), { uploadUrl: url, concurrency: 6, retryDelaysMs: QUICK_RETRIES });

    expect(resumed).toEqual({ ok: true, value: { sentBytes: content.length, totalBytes: content.length } });
    expect(slow.stats.puts - putsBefore).toBe((content.length - held) / SMALL_CHUNK);
    expect(await readStored(ctx, id)).toBe(sha256(content));
  });
});

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
