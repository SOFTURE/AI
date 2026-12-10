// Sends a browser `File` (any `Blob`) to an upload session: reads what arrived from the session's `HEAD`, then `PUT`s
// only the missing chunks with `Content-Range`, `concurrency` at a time (one by default, in order). A request the
// network cut (a failed fetch, `408`, `429`, `5xx`, or no answer within `requestTimeoutMs`) is sent again after each of
// `retryDelaysMs` before the send stops.
// The session decides the chunk size; the route refuses any other alignment. Every expected failure is a value, never
// a throw.
//
// `sendUpload` is self-contained on purpose: it references nothing outside its own body, so the package's upload
// page inlines its source (`sendUpload.toString()`) and runs the very same loop without a bundler or a second copy.
// Keep every helper inside the function and import types only.
import type { Err, Ok } from "@softure-ai/core";

/** Why a send stopped: the session is gone, the route refused it, the network failed, or the caller aborted. */
export type SendUploadErrorCode = "files.upload_expired" | "files.upload_rejected" | "files.network" | "files.upload_aborted";

/** Bytes the session holds so far out of the file's size. */
export interface UploadProgress {
  readonly sentBytes: number;
  readonly totalBytes: number;
}

export interface SendUploadOptions {
  /** The session's signed upload URL, as `createUpload` returned it. */
  readonly uploadUrl: string;
  /** Aborts between chunks and the chunk in flight; the send answers `files.upload_aborted`. */
  readonly signal?: AbortSignal;
  /** Called once with what already arrived, then after every chunk. */
  readonly onProgress?: (progress: UploadProgress) => void;
  /** The `fetch` to use; the global one by default. */
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /**
   * Chunks sent at the same time; 1 by default (one after another, in order). On a link with a long round trip one
   * request carries little at a time, so a few in parallel fill it: each is its own stream with its own window.
   */
  readonly concurrency?: number;
  /**
   * Milliseconds to wait before each new attempt at a request the network cut (a failed fetch, `408`, `429`, `5xx`);
   * none by default, so the first cut answers `files.network`. `[2000, 5000, 10000]` tries four times in about 17 s.
   */
  readonly retryDelaysMs?: readonly number[];
  /**
   * Milliseconds one request may go without an answer before it counts as a network cut (and is tried again after
   * `retryDelaysMs`); none by default. A phone that suspends a page can leave a request in flight that never settles,
   * neither answered nor failed, and without a limit the send would wait for it forever. Set it above the longest a
   * chunk may honestly take, e.g. a little over the read timeout of the proxy in front of the route.
   */
  readonly requestTimeoutMs?: number;
}

export type SendUploadResult = Ok<UploadProgress> | Err<SendUploadErrorCode>;

/**
 * Sends the chunks of `file` the session does not hold yet. Resuming is calling it again: a chunk that arrived is
 * never sent twice. `404` answers `files.upload_expired`, another `4xx` (or a file whose size is not the session's)
 * `files.upload_rejected`, a failed request, `408`, `429`, `5xx` or a request unanswered past `requestTimeoutMs` (after
 * the retries) `files.network`. The first failure stops the chunks still in flight; what arrived stays in the session.
 */
export async function sendUpload(file: Blob, options: SendUploadOptions): Promise<SendUploadResult> {
  const { uploadUrl, signal, onProgress } = options;
  const request = options.fetch ?? ((url: string, init: RequestInit) => fetch(url, init));
  const retryDelaysMs = options.retryDelaysMs ?? [];
  const requestTimeoutMs = options.requestTimeoutMs !== undefined && options.requestTimeoutMs > 0 ? options.requestTimeoutMs : null;
  const fail = (error: SendUploadErrorCode): Err<SendUploadErrorCode> => ({ ok: false, error });
  const isPassing = (status: number): boolean => status === 408 || status === 429 || status >= 500;
  const failForStatus = (status: number): Err<SendUploadErrorCode> => {
    if (status === 404) return fail("files.upload_expired");
    return fail(isPassing(status) ? "files.network" : "files.upload_rejected");
  };
  // Aborted by the caller, or by the first failed chunk so the others in flight stop too.
  const stop = new AbortController();
  const onAbort = (): void => stop.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const isAborted = (): boolean => signal?.aborted === true;
  // Called only while nothing has stopped the send yet.
  const wait = (ms: number): Promise<boolean> =>
    new Promise((resolve) => {
      const timer = setTimeout(() => {
        stop.signal.removeEventListener("abort", onStop);
        resolve(true);
      }, ms);
      function onStop(): void {
        clearTimeout(timer);
        resolve(false);
      }
      stop.signal.addEventListener("abort", onStop, { once: true });
    });
  const call = async (init: RequestInit): Promise<Response | SendUploadErrorCode> => {
    for (let attempt = 0; ; attempt += 1) {
      if (isAborted()) return "files.upload_aborted";
      let answer: Response | null = null;
      // One attempt: stopped with the send, or given up when it goes unanswered past the timeout.
      const tried = new AbortController();
      const onAttemptStop = (): void => tried.abort();
      stop.signal.addEventListener("abort", onAttemptStop, { once: true });
      const timer = requestTimeoutMs === null ? null : setTimeout(onAttemptStop, requestTimeoutMs);
      // Settles on the abort even when the fetch itself never does (a request the suspended page left hanging).
      const given = new Promise<never>((_resolve, reject) => {
        tried.signal.addEventListener("abort", () => reject(new Error("request given up")), { once: true });
      });
      try {
        answer = await Promise.race([request(uploadUrl, { ...init, signal: tried.signal }), given]);
      } catch {
        // A thrown fetch is the network, an abort or the timeout; all are expected and answered as a code below.
      } finally {
        if (timer !== null) clearTimeout(timer);
        stop.signal.removeEventListener("abort", onAttemptStop);
        // The race is over: a later abort has nobody waiting for `given`.
        given.catch(() => undefined);
      }
      if (isAborted()) return "files.upload_aborted";
      if (answer !== null && !isPassing(answer.status)) return answer;
      const delay = retryDelaysMs[attempt];
      // Out of retries, or another chunk failed meanwhile: the last answer (or the network) is the outcome.
      if (delay === undefined || stop.signal.aborted || !(await wait(delay))) return isAborted() ? "files.upload_aborted" : (answer ?? "files.network");
    }
  };

  try {
    const head = await call({ method: "HEAD" });
    if (typeof head === "string") return fail(head);
    if (!head.ok) return failForStatus(head.status);
    const totalBytes = Number(head.headers.get("upload-size"));
    const chunkSize = Number(head.headers.get("upload-chunk-size"));
    if (!Number.isSafeInteger(totalBytes) || !Number.isSafeInteger(chunkSize) || chunkSize <= 0 || totalBytes !== file.size) {
      return fail("files.upload_rejected");
    }
    const received: { start: number; end: number }[] = [];
    for (const part of (head.headers.get("upload-received") ?? "").split(",")) {
      const match = /^(\d+)-(\d+)$/.exec(part.trim());
      if (match !== null) received.push({ start: Number(match[1]), end: Number(match[2]) });
    }
    const missing: { start: number; end: number }[] = [];
    for (let start = 0; start < totalBytes; start += chunkSize) {
      const end = Math.min(start + chunkSize, totalBytes) - 1;
      if (!received.some((range) => range.start <= start && range.end >= end)) missing.push({ start, end });
    }

    let sentBytes = totalBytes - missing.reduce((sum, chunk) => sum + chunk.end - chunk.start + 1, 0);
    onProgress?.({ sentBytes, totalBytes });
    let next = 0;
    // An object, so the lanes' writes are seen after they settle.
    const outcome: { failure: Err<SendUploadErrorCode> | null } = { failure: null };
    // Each lane takes the next missing chunk until none is left or one of them failed.
    const sendLane = async (): Promise<void> => {
      while (outcome.failure === null && next < missing.length) {
        const chunk = missing[next] as { start: number; end: number };
        next += 1;
        const answer = await call({
          method: "PUT",
          headers: { "content-range": `bytes ${String(chunk.start)}-${String(chunk.end)}/${String(totalBytes)}` },
          body: file.slice(chunk.start, chunk.end + 1),
        });
        if (outcome.failure !== null) return;
        if (typeof answer === "string" || !answer.ok) {
          outcome.failure = typeof answer === "string" ? fail(answer) : failForStatus(answer.status);
          stop.abort();
          return;
        }
        sentBytes += chunk.end - chunk.start + 1;
        onProgress?.({ sentBytes, totalBytes });
      }
    };
    const wanted = Math.floor(options.concurrency ?? 1);
    const lanes = Math.min(Number.isSafeInteger(wanted) && wanted > 1 ? wanted : 1, Math.max(missing.length, 1));
    await Promise.all(Array.from({ length: lanes }, sendLane));
    if (outcome.failure !== null) return isAborted() ? fail("files.upload_aborted") : outcome.failure;
    return { ok: true, value: { sentBytes, totalBytes } };
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}
