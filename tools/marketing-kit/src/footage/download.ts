// The download of a URL clip (`FootageClip.source`). The URL may come from someone else (a tool or a queue worker
// that takes it from a user), so every hop is checked before it is requested: `http:` or `https:` without
// credentials, and every address of its host public. Redirects are followed here, never by the transport. One time
// limit covers the whole download; the body streams to a `.part` file and stops at a byte cap.
import { lookup } from "node:dns/promises";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { isIP } from "node:net";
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
  /** The transport; the global `fetch` by default. It is asked never to follow redirects. */
  fetch?: typeof globalThis.fetch;
  /** Resolves a host name before it is requested; `dns.lookup` with every address by default. */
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
  const send = options.fetch ?? globalThis.fetch;
  let target = url;
  for (let hop = 0; ; hop += 1) {
    const checked = await checkHop(target, options.resolveHost ?? resolveWithDns);
    const response = await send(checked, { signal, redirect: "manual" });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    await response.body?.cancel();
    if (hop === MAX_DOWNLOAD_REDIRECTS) throw new RefusedDownload(`more than ${String(MAX_DOWNLOAD_REDIRECTS)} redirects`);
    const location = response.headers.get("location");
    if (location === null) throw new ServerAnswer(`the server answered ${String(response.status)} without a location`);
    target = new URL(location, checked).toString();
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
  let length = 0;
  await pipeline(
    body,
    async function* (chunks: AsyncIterable<Buffer>) {
      for await (const chunk of chunks) {
        length += chunk.length;
        if (length > maxBytes) throw new RefusedDownload(`the file is larger than ${String(maxBytes)} bytes`);
        yield chunk;
      }
    },
    createWriteStream(part),
    { signal },
  );
}
