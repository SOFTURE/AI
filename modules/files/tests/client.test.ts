// The browser sender against the real upload route: what it sends, what it skips when resuming, the progress it
// reports, the codes it answers, and the upload page running the very same source.
import { sendUpload, type SendUploadOptions, type UploadProgress } from "@softure-ai/files/client";
import { createUpload, finalizeUpload, getUpload, serveUpload, type FilesContext } from "@softure-ai/files/server";
import { runInThisContext, Script } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { ALICE, closeTestFiles, createTestFiles, HOUR_MS, type TestFiles } from "./support.js";

const CHUNK = 1024;
const CONTENT = "a".repeat(CHUNK) + "b".repeat(CHUNK) + "c".repeat(CHUNK / 2);
type Fetch = NonNullable<SendUploadOptions["fetch"]>;

describe("sendUpload", () => {
  let test: TestFiles;

  async function open(): Promise<{ ctx: FilesContext; url: string; id: string; requests: string[]; route: Fetch }> {
    test = await createTestFiles({ files: { uploads: { chunkBytes: CHUNK } } });
    const created = await createUpload(test.ctx, { ownerId: ALICE, name: "clip.mp4", contentType: "video/mp4", size: CONTENT.length });
    if (!created.ok) throw new Error(`setup: ${created.error}`);
    const ctx = test.ctx;
    const requests: string[] = [];
    const route: Fetch = (url, init) => {
      const request = new Request(url, init);
      requests.push(`${request.method} ${request.headers.get("content-range") ?? ""}`.trim());
      return serveUpload(ctx, request);
    };
    return { ctx, url: created.value.uploadUrl, id: created.value.uploadId, requests, route };
  }

  afterEach(closeTestFiles);

  it("sends every chunk in order with its range, reports progress, and the session finalizes", async () => {
    const { ctx, url, id, requests, route } = await open();
    const progress: UploadProgress[] = [];
    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route, onProgress: (step) => progress.push(step) });

    expect(sent).toEqual({ ok: true, value: { sentBytes: CONTENT.length, totalBytes: CONTENT.length } });
    expect(requests).toEqual(["HEAD", "PUT bytes 0-1023/2560", "PUT bytes 1024-2047/2560", "PUT bytes 2048-2559/2560"]);
    expect(progress.map((step) => step.sentBytes)).toEqual([0, 1024, 2048, 2560]);
    const finalized = await finalizeUpload(ctx, id);
    expect(finalized.ok && finalized.value.size).toBe(CONTENT.length);
  });

  it("sends only the chunks the session is missing when it resumes", async () => {
    const { ctx, url, id, requests, route } = await open();
    const middle = new Request(url, { method: "PUT", headers: { "content-range": "bytes 1024-2047/2560" }, body: CONTENT.slice(CHUNK, 2 * CHUNK) });
    expect((await serveUpload(ctx, middle)).status).toBe(200);
    const progress: number[] = [];

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route, onProgress: (step) => progress.push(step.sentBytes) });

    expect(sent.ok).toBe(true);
    expect(requests).toEqual(["HEAD", "PUT bytes 0-1023/2560", "PUT bytes 2048-2559/2560"]);
    expect(progress).toEqual([1024, 2048, 2560]);
    expect((await getUpload(ctx, id))?.state).toBe("complete");
  });

  it("sends nothing to a session that already holds the file, finalized or not", async () => {
    const { ctx, url, id, requests, route } = await open();
    expect((await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route })).ok).toBe(true);
    expect((await finalizeUpload(ctx, id)).ok).toBe(true);
    requests.length = 0;

    const again = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route });

    expect(again).toEqual({ ok: true, value: { sentBytes: CONTENT.length, totalBytes: CONTENT.length } });
    expect(requests).toEqual(["HEAD"]);
  });

  it("answers files.upload_expired for an expired session and files.upload_rejected for a file of another size", async () => {
    const { url, requests, route } = await open();
    expect(await sendUpload(new Blob([CONTENT.slice(1)]), { uploadUrl: url, fetch: route })).toEqual({ ok: false, error: "files.upload_rejected" });
    expect(requests).toEqual(["HEAD"]);

    test.clock.advance(24 * HOUR_MS);
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route })).toEqual({ ok: false, error: "files.upload_expired" });
  });

  it("maps a refused chunk to files.upload_rejected and 429 or 5xx to files.network", async () => {
    const { url, route } = await open();
    const answering =
      (status: number): Fetch =>
      async (target, init) =>
        init.method === "PUT" ? new Response(null, { status }) : route(target, init);

    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: answering(416) })).toEqual({ ok: false, error: "files.upload_rejected" });
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: answering(400) })).toEqual({ ok: false, error: "files.upload_rejected" });
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: answering(429) })).toEqual({ ok: false, error: "files.network" });
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: answering(503) })).toEqual({ ok: false, error: "files.network" });
  });

  it("answers files.network when a request throws", async () => {
    const { url, route } = await open();
    let calls = 0;
    const dropping: Fetch = (target, init) => {
      calls += 1;
      return calls === 3 ? Promise.reject(new TypeError("Failed to fetch")) : route(target, init);
    };
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: dropping })).toEqual({ ok: false, error: "files.network" });
  });

  it("stops at the abort and answers files.upload_aborted; a later send resumes", async () => {
    const { ctx, url, id, requests, route } = await open();
    const controller = new AbortController();
    const aborted = await sendUpload(new Blob([CONTENT]), {
      uploadUrl: url,
      fetch: route,
      signal: controller.signal,
      onProgress: (step) => {
        if (step.sentBytes === CHUNK) controller.abort();
      },
    });
    expect(aborted).toEqual({ ok: false, error: "files.upload_aborted" });
    expect(requests).toEqual(["HEAD", "PUT bytes 0-1023/2560"]);

    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route, signal: AbortSignal.abort() })).toEqual({
      ok: false,
      error: "files.upload_aborted",
    });
    expect((await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route })).ok).toBe(true);
    expect((await getUpload(ctx, id))?.receivedBytes).toBe(CONTENT.length);
  });

  it("sends the missing chunks several at a time with concurrency, and the session finalizes", async () => {
    const { ctx, url, id, requests, route } = await open();
    let inFlight = 0;
    let mostInFlight = 0;
    const slow: Fetch = async (target, init) => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      try {
        return await route(target, init);
      } finally {
        inFlight -= 1;
      }
    };
    const progress: number[] = [];

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: slow, concurrency: 2, onProgress: (step) => progress.push(step.sentBytes) });

    expect(sent).toEqual({ ok: true, value: { sentBytes: 2560, totalBytes: 2560 } });
    expect(mostInFlight).toBe(2);
    expect(requests.slice(0, 3)).toEqual(["HEAD", "PUT bytes 0-1023/2560", "PUT bytes 1024-2047/2560"]);
    expect([...requests].sort()).toEqual(["HEAD", "PUT bytes 0-1023/2560", "PUT bytes 1024-2047/2560", "PUT bytes 2048-2559/2560"]);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(2560);
    expect(progress).toHaveLength(4);
    expect((await finalizeUpload(ctx, id)).ok).toBe(true);
  });

  it.each([
    ["more lanes than missing chunks", 8],
    ["zero", 0],
    ["a fraction below one", 0.5],
    ["not a number", Number.NaN],
  ])("sends every chunk once when concurrency is %s", async (_name, concurrency) => {
    const { url, requests, route } = await open();
    expect((await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route, concurrency })).ok).toBe(true);
    expect([...requests].sort()).toEqual(["HEAD", "PUT bytes 0-1023/2560", "PUT bytes 1024-2047/2560", "PUT bytes 2048-2559/2560"]);
  });

  it("sends a cut request again after each retry delay and goes on once it gets through", async () => {
    const { ctx, url, id, requests, route } = await open();
    const answers = [408, 503, 429];
    let calls = 0;
    const flaky: Fetch = (target, init) => {
      calls += 1;
      if (calls === 1) return Promise.reject(new TypeError("Failed to fetch"));
      if (init.method === "PUT" && answers.length > 0) {
        requests.push(`cut ${String(answers[0])}`);
        return Promise.resolve(new Response(null, { status: answers.shift() }));
      }
      return route(target, init);
    };

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: flaky, retryDelaysMs: [1, 1, 1] });

    expect(sent.ok).toBe(true);
    expect(requests).toEqual(["HEAD", "cut 408", "cut 503", "cut 429", "PUT bytes 0-1023/2560", "PUT bytes 1024-2047/2560", "PUT bytes 2048-2559/2560"]);
    expect((await getUpload(ctx, id))?.state).toBe("complete");
  });

  it("answers files.network once the retries run out, and never retries a refusal", async () => {
    const { url, route } = await open();
    let puts = 0;
    const answering =
      (status: number): Fetch =>
      async (target, init) => {
        if (init.method !== "PUT") return route(target, init);
        puts += 1;
        return new Response(null, { status });
      };

    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: answering(502), retryDelaysMs: [1, 1] })).toEqual({ ok: false, error: "files.network" });
    expect(puts).toBe(3);
    puts = 0;
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: answering(400), retryDelaysMs: [1, 1] })).toEqual({ ok: false, error: "files.upload_rejected" });
    expect(puts).toBe(1);
    puts = 0;
    const throwing: Fetch = (target, init) => {
      if (init.method !== "PUT") return route(target, init);
      puts += 1;
      return Promise.reject(new TypeError("Failed to fetch"));
    };
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: throwing, retryDelaysMs: [1] })).toEqual({ ok: false, error: "files.network" });
    expect(puts).toBe(2);
  });

  it("answers files.storage_full at once for a 507 from a server out of space, never retried", async () => {
    const { url, route } = await open();
    let puts = 0;
    const full: Fetch = async (target, init) => {
      if (init.method !== "PUT") return route(target, init);
      puts += 1;
      return Response.json({ error: "files.storage_full" }, { status: 507 });
    };
    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: full, retryDelaysMs: [1, 1, 1] })).toEqual({ ok: false, error: "files.storage_full" });
    expect(puts).toBe(1);
  });

  it("answers files.upload_aborted when the caller aborts during a retry wait", async () => {
    const { url, route } = await open();
    const controller = new AbortController();
    const cutting: Fetch = async (target, init) => {
      if (init.method !== "PUT") return route(target, init);
      setTimeout(() => controller.abort(), 1);
      return new Response(null, { status: 503 });
    };
    const started = Date.now();

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: cutting, signal: controller.signal, retryDelaysMs: [60_000] });

    expect(sent).toEqual({ ok: false, error: "files.upload_aborted" });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("gives up a request left unanswered past requestTimeoutMs, even one deaf to its signal, and sends it again", async () => {
    const { ctx, url, id, requests, route } = await open();
    const given: AbortSignal[] = [];
    let hung = 0;
    // The first two PUTs never settle and ignore their signal, as a request a suspended phone page left in flight.
    const hanging: Fetch = (target, init) => {
      if (init.method === "PUT" && hung < 2) {
        hung += 1;
        requests.push("hung");
        if (init.signal !== null && init.signal !== undefined) given.push(init.signal);
        return new Promise<Response>(() => undefined);
      }
      return route(target, init);
    };

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: hanging, requestTimeoutMs: 40, retryDelaysMs: [1, 1] });

    expect(sent).toEqual({ ok: true, value: { sentBytes: 2560, totalBytes: 2560 } });
    expect(requests).toEqual(["HEAD", "hung", "hung", "PUT bytes 0-1023/2560", "PUT bytes 1024-2047/2560", "PUT bytes 2048-2559/2560"]);
    expect(given.map((signal) => signal.aborted)).toEqual([true, true]);
    expect((await getUpload(ctx, id))?.state).toBe("complete");
  });

  it("answers files.network when every attempt goes unanswered past requestTimeoutMs", async () => {
    const { url, route } = await open();
    let puts = 0;
    const silent: Fetch = (target, init) => {
      if (init.method !== "PUT") return route(target, init);
      puts += 1;
      return new Promise<Response>(() => undefined);
    };
    const started = Date.now();

    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: silent, requestTimeoutMs: 30, retryDelaysMs: [1] })).toEqual({
      ok: false,
      error: "files.network",
    });
    expect(puts).toBe(2);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("answers files.upload_aborted at once when the caller aborts a request deaf to its signal", async () => {
    const { url, route } = await open();
    const controller = new AbortController();
    const deaf: Fetch = (target, init) => {
      if (init.method !== "PUT") return route(target, init);
      setTimeout(() => controller.abort(), 1);
      return new Promise<Response>(() => undefined);
    };
    const started = Date.now();

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: deaf, signal: controller.signal, requestTimeoutMs: 60_000, retryDelaysMs: [60_000] });

    expect(sent).toEqual({ ok: false, error: "files.upload_aborted" });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it.each([
    ["no requestTimeoutMs", undefined],
    ["a requestTimeoutMs of 0", 0],
    ["a requestTimeoutMs longer than the answers", 5_000],
  ])("waits for a slow answer with %s, and an answered request is never aborted later", async (_name, requestTimeoutMs) => {
    const { url, route } = await open();
    const signals: AbortSignal[] = [];
    const slow: Fetch = async (target, init) => {
      if (init.signal !== null && init.signal !== undefined) signals.push(init.signal);
      await new Promise((resolve) => setTimeout(resolve, 20));
      return route(target, init);
    };

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: slow, ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs }) });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(sent.ok).toBe(true);
    expect(signals.length).toBe(4);
    expect(signals.some((signal) => signal.aborted)).toBe(false);
  });

  it("answers files.upload_aborted when the caller aborts while a chunk is answered", async () => {
    const { url, route } = await open();
    const controller = new AbortController();
    const abortingOnAnswer: Fetch = async (target, init) => {
      const answer = await route(target, init);
      if (init.method === "PUT") controller.abort();
      return answer;
    };

    expect(await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: abortingOnAnswer, signal: controller.signal })).toEqual({
      ok: false,
      error: "files.upload_aborted",
    });
  });

  it("stops the other chunks in flight at the first failure; a later send resumes from what arrived", async () => {
    const { ctx, url, id, route } = await open();
    const signals: AbortSignal[] = [];
    const failingFirst: Fetch = async (target, init) => {
      if (init.method !== "PUT") return route(target, init);
      const range = new Headers(init.headers).get("content-range") ?? "";
      if (range.startsWith("bytes 0-")) return new Response(null, { status: 400 });
      if (init.signal !== null && init.signal !== undefined) signals.push(init.signal);
      // Held until the failure aborts it, as a slow chunk would be.
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
      });
    };

    const sent = await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: failingFirst, concurrency: 3, retryDelaysMs: [1] });

    expect(sent).toEqual({ ok: false, error: "files.upload_rejected" });
    expect(signals.length).toBe(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect((await sendUpload(new Blob([CONTENT]), { uploadUrl: url, fetch: route, concurrency: 3 })).ok).toBe(true);
    expect((await getUpload(ctx, id))?.state).toBe("complete");
  });

  describe("with adaptConcurrency", () => {
    const CHUNKS = 16;
    const BIG = Array.from({ length: CHUNKS }, (_value, index) => String.fromCharCode(97 + index).repeat(CHUNK)).join("");

    async function openBig(): Promise<{ ctx: FilesContext; url: string; id: string; route: Fetch }> {
      test = await createTestFiles({ files: { uploads: { chunkBytes: CHUNK } } });
      const created = await createUpload(test.ctx, { ownerId: ALICE, name: "clip.mp4", contentType: "video/mp4", size: BIG.length });
      if (!created.ok) throw new Error(`setup: ${created.error}`);
      const ctx = test.ctx;
      return { ctx, url: created.value.uploadUrl, id: created.value.uploadId, route: (target, init) => serveUpload(ctx, new Request(target, init)) };
    }

    /**
     * A thin link in front of the route: a PUT that shared the link with more than `capacity` PUTs at any moment of its
     * life is answered 502 (as a proxy whose read timeout cut a body that arrived too slowly); the rest reach the route.
     */
    function thinLink(route: Fetch, capacity: number): { fetch: Fetch; puts: string[]; mostInFlight: () => number } {
      let inFlight = 0;
      let most = 0;
      const live = new Set<{ crowd: number }>();
      const puts: string[] = [];
      const fetch: Fetch = async (target, init) => {
        if (init.method !== "PUT") return route(target, init);
        puts.push(new Headers(init.headers).get("content-range") ?? "");
        const self = { crowd: 0 };
        live.add(self);
        inFlight += 1;
        most = Math.max(most, inFlight);
        for (const other of live) other.crowd = Math.max(other.crowd, inFlight);
        try {
          await new Promise((resolve) => setTimeout(resolve, 5));
          if (self.crowd > capacity) return new Response(null, { status: 502 });
          return await route(target, init);
        } finally {
          live.delete(self);
          inFlight -= 1;
        }
      };
      return { fetch, puts, mostInFlight: () => most };
    }

    async function readBack(ctx: FilesContext, id: string): Promise<number | false> {
      const finalized = await finalizeUpload(ctx, id);
      return finalized.ok && finalized.value.size;
    }

    it("lowers the chunks in flight to what a thin link carries and the file arrives whole, where a fixed number stalls", async () => {
      const fixed = await openBig();
      const fixedLink = thinLink(fixed.route, 2);
      const stalled = await sendUpload(new Blob([BIG]), { uploadUrl: fixed.url, fetch: fixedLink.fetch, concurrency: 8, retryDelaysMs: [1, 1, 1] });
      expect(stalled).toEqual({ ok: false, error: "files.network" });
      await closeTestFiles();

      const { ctx, url, id, route } = await openBig();
      const link = thinLink(route, 2);
      const limits: number[] = [];
      const sent = await sendUpload(new Blob([BIG]), {
        uploadUrl: url,
        fetch: link.fetch,
        concurrency: 8,
        adaptConcurrency: true,
        retryDelaysMs: [1, 1, 1],
        onConcurrency: (limit) => limits.push(limit),
      });

      expect(sent).toEqual({ ok: true, value: { sentBytes: BIG.length, totalBytes: BIG.length } });
      // One congestion halves the limit once, not once per cut request.
      expect(limits.slice(0, 2)).toEqual([4, 2]);
      expect(Math.min(...limits)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...limits)).toBeLessThanOrEqual(8);
      expect(await readBack(ctx, id)).toBe(BIG.length);
    });

    it("hands a cut chunk back instead of retrying it while more lanes run than the lowered limit, and sends it once it fits", async () => {
      const { ctx, url, id, route } = await openBig();
      const link = thinLink(route, 1);

      const limits: number[] = [];
      const sent = await sendUpload(new Blob([BIG]), {
        uploadUrl: url,
        fetch: link.fetch,
        concurrency: 4,
        adaptConcurrency: true,
        retryDelaysMs: [1, 1],
        onConcurrency: (limit) => limits.push(limit),
      });

      // Two retries each: a link that carries one request at a time cuts every round of two or more, so only lanes that
      // give way (without spending a retry) let the file through.
      expect(sent.ok).toBe(true);
      expect(limits.slice(0, 2)).toEqual([2, 1]);
      expect(new Set(link.puts).size).toBe(CHUNKS);
      expect(await readBack(ctx, id)).toBe(BIG.length);
    });

    it("raises the limit by one after as many delivered chunks in a row, up to concurrency", async () => {
      const { ctx, url, id, route } = await openBig();
      const link = thinLink(route, Number.POSITIVE_INFINITY);
      const limits: number[] = [];

      const sent = await sendUpload(new Blob([BIG]), {
        uploadUrl: url,
        fetch: link.fetch,
        concurrency: 4,
        adaptConcurrency: true,
        startConcurrency: 1,
        onConcurrency: (limit) => limits.push(limit),
      });

      expect(sent.ok).toBe(true);
      expect(limits).toEqual([2, 3, 4]);
      expect(link.mostInFlight()).toBe(4);
      expect(link.puts.length).toBe(CHUNKS);
      expect(await readBack(ctx, id)).toBe(BIG.length);
    });

    it.each([
      ["below one starts at one", 0, true, 1],
      ["above concurrency starts at concurrency", 99, true, 3],
      ["not a number starts at concurrency", Number.NaN, true, 3],
      ["is ignored without adaptConcurrency", 1, false, 3],
    ])("startConcurrency %s", async (_name, startConcurrency, adaptConcurrency, inFlight) => {
      const { url, route } = await openBig();
      // Wide enough for any limit, so the limit never moves and the first lanes show where it started.
      const link = thinLink(route, Number.POSITIVE_INFINITY);
      const first: number[] = [];
      let started = false;
      const watched: Fetch = async (target, init) => {
        const answer = link.fetch(target, init);
        if (init.method === "PUT" && !started) {
          started = true;
          // Measured before any chunk settles: the lanes the send opened at once.
          await new Promise((resolve) => setTimeout(resolve, 1));
          first.push(link.mostInFlight());
        }
        return answer;
      };

      const sent = await sendUpload(new Blob([BIG]), { uploadUrl: url, fetch: watched, concurrency: 3, adaptConcurrency, startConcurrency });

      expect(sent.ok).toBe(true);
      expect(first).toEqual([inFlight]);
    });

    it("keeps one lane and the plain retries when concurrency is one", async () => {
      const { url, route } = await openBig();
      const link = thinLink(route, 0);
      const limits: number[] = [];

      const sent = await sendUpload(new Blob([BIG]), { uploadUrl: url, fetch: link.fetch, adaptConcurrency: true, retryDelaysMs: [1], onConcurrency: (limit) => limits.push(limit) });

      expect(sent).toEqual({ ok: false, error: "files.network" });
      expect(link.puts.length).toBe(2);
      expect(limits).toEqual([]);
    });

    it("stops at the cut that outlasts its retries on the last lane", async () => {
      const { url, route } = await openBig();
      const link = thinLink(route, 0);
      const limits: number[] = [];

      const sent = await sendUpload(new Blob([BIG]), { uploadUrl: url, fetch: link.fetch, concurrency: 4, adaptConcurrency: true, retryDelaysMs: [1, 1], onConcurrency: (limit) => limits.push(limit) });

      expect(sent).toEqual({ ok: false, error: "files.network" });
      expect(limits).toEqual([2, 1]);
    });
  });

  it("is the loop of the upload page: the page's inlined source runs on its own", async () => {
    const { ctx, url, id, route } = await open();
    const page = await serveUpload(ctx, new Request(url, { headers: { accept: "text/html" } }));
    const script = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(await page.text())?.[1] ?? "";
    expect(script.startsWith("const sendUpload = (async function sendUpload(")).toBe(true);
    // The whole page script compiles, and the sender part of it works without anything around it.
    expect(() => new Script(script)).not.toThrow();
    const source = script.slice("const sendUpload = ".length, script.indexOf(";\nconst config"));
    const inlined = runInThisContext(source) as typeof sendUpload;

    expect(await inlined(new Blob([CONTENT]), { uploadUrl: url, fetch: route })).toEqual({ ok: true, value: { sentBytes: 2560, totalBytes: 2560 } });
    expect((await getUpload(ctx, id))?.state).toBe("complete");
  });
});
