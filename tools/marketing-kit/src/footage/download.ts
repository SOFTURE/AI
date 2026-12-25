// The download of a URL clip (`FootageClip.source`). The URL may come from someone else (a tool or a queue worker
// that takes it from a user), so every hop is checked before it is requested: `http:` or `https:` without
// credentials, and every address of its host public. Without a caller's `fetch`, the request goes through
// `node:http`/`node:https` whose socket lookup runs the same check, so the address checked is the one connected to.
// Redirects are followed here, never by the transport. One time limit covers the whole download; the body streams
// to a `.part` file and stops at a byte cap.
import { lookup } from "node:dns/promises";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { request as requestHttp, type IncomingMessage, type RequestOptions } from "node:http";
import { request as requestHttps } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { err, ok, type FootageResult } from "./failure.js";
import { isPublicAddress } from "./public-address.js";

/** How long a whole download may take by default: ten minutes. */
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
/** The largest file downloaded by default: 2 GiB, room for a long 4K clip. */
export const DEFAULT_MAX_DOWNLOAD_BYTES = 2 * 1024 ** 3;
/** Redirects followed before a download fails. */
export const MAX_DOWNLOAD_REDIRECTS = 5;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Every address a host name resolves to. */
export type ResolveHost = (hostname: string) => Promise<string[]>;

export interface ClipDownloadOptions {
  log: (line: string) => void;
  /**
   * The transport, asked never to follow redirects. By default `createPinnedFetch`, which checks every address at
   * connect time too; a caller's `fetch` gets only the check before each request.
   */
  fetch?: typeof globalThis.fetch;
  /** Resolves a host name, before each request and in the default transport's socket lookup; `dns.lookup` by default. */
  resolveHost?: ResolveHost;
  /** The caller's stop: an abort rejects with its reason. */
  signal?: AbortSignal;
  /** The longest the whole download may take, every redirect and the body included; default 10 minutes. */
  timeoutMs?: number;
  /** The most bytes the file may have; default 2 GiB. */
  maxBytes?: number;
}

const resolveWithDns: ResolveHost = async (hostname) => (await lookup(hostname, { all: true })).map((entry) => entry.address);

/** A refusal that ends the download as an `input` failure: a retry would get the same answer. */
class RefusedDownload extends Error {}

/**
 * Downloads `url` to `file`, unless `file` already exists. A hop that is not `http:` or `https:`, carries credentials,
 * or names a host with an address that is not public is refused before it is requested, as is a redirect past
 * {@link MAX_DOWNLOAD_REDIRECTS} and a file over `maxBytes` (declared or streamed): `input` failures. A server error,
 * a network failure or the time limit: `process` failures. The caller's abort rejects with its reason.
 */
export async function downloadClip(url: string, file: string, options: ClipDownloadOptions): Promise<FootageResult<string>> {
  if (existsSync(file)) return ok(file);
  options.log(`download: ${url}`);
  const timeoutMs = options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_DOWNLOAD_BYTES;
  const controller = new AbortController();
  let isTimedOut = false;
  const timer = setTimeout(() => {
    isTimedOut = true;
    controller.abort(new Error(`the download of ${url} ran out of time`));
  }, timeoutMs);
  const onAbort = (): void => {
    controller.abort(options.signal?.reason);
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });
  const part = `${file}.part`;
  try {
    options.signal?.throwIfAborted();
    const response = await requestFollowingRedirects(url, controller.signal, options);
    if (!response.ok) return err(`downloading ${url}: the server answered ${String(response.status)}`);
    const declared = Number(response.headers.get("content-length") ?? Number.NaN);
    if (declared > maxBytes) {
      await response.body?.cancel();
      throw new RefusedDownload(`the file is larger than ${String(maxBytes)} bytes`);
    }
    mkdirSync(dirname(file), { recursive: true });
    await writeCapped(response, part, maxBytes, controller.signal);
    renameSync(part, file);
    return ok(file);
  } catch (error) {
    rmSync(part, { force: true });
    options.signal?.throwIfAborted();
    if (error instanceof RefusedDownload) return err(`downloading ${url}: ${error.message}`, { kind: "input" });
    if (isTimedOut) return err(`downloading ${url}: no whole file within ${String(timeoutMs / 1000)} s`);
    if (error instanceof ServerAnswer) return err(`downloading ${url}: ${error.message}`);
    return err(`downloading ${url} failed: ${String(error)}`);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

/** A server answer that ends the download as a `process` failure. */
class ServerAnswer extends Error {}

/** Requests `url` and each redirect it leads to, checking every hop first; answers the first response that is not a redirect. */
async function requestFollowingRedirects(url: string, signal: AbortSignal, options: ClipDownloadOptions): Promise<Response> {
  const send = options.fetch ?? createPinnedFetch({ resolveHost: options.resolveHost ?? resolveWithDns });
  let target = url;
  for (let hop = 0; ; hop += 1) {
    const checked = await checkHop(target, options.resolveHost ?? resolveWithDns);
    const response = await send(checked, { signal, redirect: "manual" });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    await response.body?.cancel();
    if (hop === MAX_DOWNLOAD_REDIRECTS) throw new RefusedDownload(`more than ${String(MAX_DOWNLOAD_REDIRECTS)} redirects`);
    const location = response.headers.get("location");
    if (location === null) throw new ServerAnswer(`the server answered ${String(response.status)} without a location`);
    const next = new URL(location, checked);
    if (checked.protocol === "https:" && next.protocol === "http:") throw new RefusedDownload(`${next.toString()} leaves https for http`);
    target = next.toString();
  }
}

/** The hop's URL when it may be requested; throws `RefusedDownload` otherwise. */
async function checkHop(target: string, resolveHost: ResolveHost): Promise<URL> {
  const parsed = URL.parse(target);
  if (parsed === null || (parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username !== "" || parsed.password !== "") {
    throw new RefusedDownload(`${target} is not an http or https URL without credentials`);
  }
  const host = parsed.hostname.startsWith("[") ? parsed.hostname.slice(1, -1) : parsed.hostname;
  if (isIP(host) !== 0) {
    if (!isPublicAddress(host)) throw new RefusedDownload(`${target} is not a public address`);
    return parsed;
  }
  const addresses = await resolveHost(host);
  if (addresses.length === 0 || !addresses.every((address) => isPublicAddress(address))) {
    throw new RefusedDownload(`${host} resolves to an address that is not public`);
  }
  return parsed;
}

/** Streams the body to `part`, failing with `RefusedDownload` once it passes `maxBytes`. */
async function writeCapped(response: Response, part: string, maxBytes: number, signal: AbortSignal): Promise<void> {
  const body = response.body === null ? Readable.from([]) : Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>);
  const output = createWriteStream(part);
  let length = 0;
  try {
    await pipeline(
      body,
      async function* (chunks: AsyncIterable<Buffer>) {
        for await (const chunk of chunks) {
          length += chunk.length;
          if (length > maxBytes) throw new RefusedDownload(`the file is larger than ${String(maxBytes)} bytes`);
          yield chunk;
        }
      },
      output,
      { signal },
    );
  } catch (error) {
    // A failed pipeline rejects before the destroyed file stream has finished opening and closing its file; the
    // caller's cleanup must run after that, or the part file appears once the cleanup is done.
    if (!output.closed) await once(output, "close");
    throw error;
  }
}

/** Statuses whose response has no body by definition. */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

export interface PinnedFetchOptions {
  resolveHost: ResolveHost;
  /** The address rule; `isPublicAddress` by default (a test seam, to reach a server on loopback). */
  isAllowedAddress?: (address: string) => boolean;
}

/**
 * A GET-only `fetch` over `node:http`/`node:https` whose socket lookup resolves the host with `resolveHost` and fails
 * with an `input` refusal unless every address passes `isAllowedAddress`: the address that is checked is the one
 * connected to. No pooled socket (`agent: false`), no redirect followed, no content encoding asked for. An abort of
 * `init.signal` rejects with its reason. An IP literal skips the lookup: `downloadClip` checks literals itself.
 */
export function createPinnedFetch(options: PinnedFetchOptions): typeof globalThis.fetch {
  const isAllowedAddress = options.isAllowedAddress ?? isPublicAddress;
  const lookup: LookupFunction = (hostname, lookupOptions, callback) => {
    options.resolveHost(hostname).then(
      (addresses) => {
        const first = addresses[0];
        if (first === undefined || !addresses.every((address) => isAllowedAddress(address))) {
          callback(new RefusedDownload(`${hostname} resolves to an address that is not public`), "", 0);
          return;
        }
        if (lookupOptions.all === true) {
          // The `all` form passes the list where the single form passes one address.
          (callback as unknown as (error: null, entries: { address: string; family: number }[]) => void)(null, addresses.map((address) => ({ address, family: isIP(address) })));
          return;
        }
        callback(null, first, isIP(first));
      },
      (error: unknown) => {
        callback(error instanceof Error ? error : new Error(String(error)), "", 0);
      },
    );
  };
  const pinnedFetch = (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const target = new URL(input instanceof Request ? input.url : input.toString());
    const signal = init.signal ?? undefined;
    const sent: RequestOptions = { method: "GET", agent: false, lookup, headers: { accept: "*/*" } };
    return new Promise<Response>((resolve, reject) => {
      signal?.throwIfAborted();
      const request = target.protocol === "https:" ? requestHttps(target, sent) : requestHttp(target, sent);
      let incoming: IncomingMessage | undefined;
      // One abort ends the request, the body stream and the pending answer with the signal's reason.
      const onAbort = (): void => {
        const reason = signal?.reason as Error;
        request.destroy(reason);
        incoming?.destroy(reason);
        reject(reason);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      request.on("error", (error) => {
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      });
      request.on("response", (answer) => {
        incoming = answer;
        answer.on("close", () => signal?.removeEventListener("abort", onAbort));
        try {
          resolve(toResponse(answer));
        } catch (error) {
          answer.destroy();
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
      request.end();
    });
  };
  return pinnedFetch;
}

/** A `Response` over the incoming message: its status, headers and its body as a stream. */
function toResponse(incoming: IncomingMessage): Response {
  const headers = new Headers();
  for (let index = 0; index + 1 < incoming.rawHeaders.length; index += 2) {
    headers.append(incoming.rawHeaders[index] ?? "", incoming.rawHeaders[index + 1] ?? "");
  }
  const status = incoming.statusCode ?? 0;
  if (NULL_BODY_STATUSES.has(status)) {
    incoming.resume();
    return new Response(null, { status, headers });
  }
  return new Response(Readable.toWeb(incoming) as ReadableStream<Uint8Array>, { status, headers });
}
