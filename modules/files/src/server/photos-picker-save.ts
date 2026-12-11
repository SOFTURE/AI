// Saving one picked Google Photos item: its bytes are fetched from the item's `baseUrl` with the user's bearer token
// (a video with `=dv`, Google's high-quality transcode, only once its processing is `READY`; a photo with `=d`, its
// Exif kept except the location) and streamed straight into `saveFile`, so the size cap, the quota, the dedupe and the
// expiry are those of any other save. The token goes only to Google's media hosts: the base URL and every redirect
// must pass `isAllowedMediaUrl` (https on `*.googleusercontent.com` by default), followed by hand, never by `fetch`.
import { err, type Err, type Ok } from "@softure-ai/core";
import type { FilesPickerErrorCode, FilesSaveErrorCode, StoredFile } from "../contract.js";
import type { FilesContext } from "./context.js";
import { DEFAULT_CONTENT_TYPE, normalizeContentType } from "./names.js";
import { saveFile } from "./save.js";
import type { PickedMediaItem } from "./photos-picker.js";

/** The time one item's download may take when the caller gives none: ten minutes, for a long video on a slow day. */
export const PICKED_ITEM_DEFAULT_TIMEOUT_MS = 10 * 60_000;

/** The redirects one download may follow. */
const MAX_REDIRECTS = 3;

/** The name of an item Google gives no file name for. */
export const PICKED_ITEM_DEFAULT_NAME = "google-photos-item";

/** Google's media hosts: https on the default port, a host under `googleusercontent.com`. */
export function isGoogleMediaUrl(url: URL): boolean {
  return url.protocol === "https:" && url.port === "" && (url.hostname === "googleusercontent.com" || url.hostname.endsWith(".googleusercontent.com"));
}

export interface SavePickedMediaItemInput {
  readonly ownerId: string;
  readonly item: PickedMediaItem;
  /** The user's access token; it goes only to the URLs `isAllowedMediaUrl` lets through. */
  readonly accessToken: string;
  readonly kind?: string;
  readonly expiresAt?: Date;
  readonly ttlSeconds?: number;
  /** The longest the download may take, redirects and body included; {@link PICKED_ITEM_DEFAULT_TIMEOUT_MS} by default. */
  readonly timeoutMs?: number;
  /** Which URLs may receive the token; {@link isGoogleMediaUrl} by default (tests allow their loopback fake). */
  readonly isAllowedMediaUrl?: (url: URL) => boolean;
  /** `globalThis.fetch` by default. */
  readonly fetch?: typeof fetch;
}

export type SavePickedMediaItemErrorCode = FilesPickerErrorCode | FilesSaveErrorCode;

export type SavePickedMediaItemResult = Ok<StoredFile> | Err<SavePickedMediaItemErrorCode>;

/** The download suffix: `=dv` for a video, `=d` for a photo (the bytes, not a resized preview). */
export function getPickedItemDownloadUrl(item: PickedMediaItem): string {
  return `${item.baseUrl}${item.type === "VIDEO" ? "=dv" : "=d"}`;
}

/** Why a video cannot be downloaded yet (or ever); null when it can. */
function checkVideoReady(item: PickedMediaItem): FilesPickerErrorCode | null {
  if (item.video === null || item.video.status === "READY") return null;
  return item.video.status === "FAILED" ? "files.picker_media_failed" : "files.picker_media_not_ready";
}

/** The code of a refused download: 401 a refused token, 403, 404 and 410 a base URL past its 60 minutes. */
function readDownloadRefusal(status: number): FilesPickerErrorCode {
  if (status === 401) return "files.picker_unauthorized";
  if (status === 403 || status === 404 || status === 410) return "files.picker_url_expired";
  return "files.picker_failed";
}

type Reached = Ok<Response> | Err<FilesPickerErrorCode>;

/** GETs the URL with the token, following redirects by hand while each target is allowed. */
async function reachMedia(start: string, input: SavePickedMediaItemInput, signal: AbortSignal): Promise<Reached> {
  const fetcher = input.fetch ?? globalThis.fetch;
  const isAllowed = input.isAllowedMediaUrl ?? isGoogleMediaUrl;
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowed(url)) return err("files.picker_url_not_allowed");
    let response: Response;
    try {
      response = await fetcher(url, { method: "GET", redirect: "manual", signal, headers: { authorization: `Bearer ${input.accessToken}` } });
    } catch {
      // A refused connection or an abort: the code says which.
      return err(signal.aborted ? "files.picker_timeout" : "files.picker_failed");
    }
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location !== null) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || response.body === null) {
      await response.body?.cancel();
      return err(readDownloadRefusal(response.status));
    }
    return { ok: true, value: response };
  }
  return err("files.picker_failed");
}

/**
 * Downloads one picked item and saves it for `ownerId`. Refusals are codes: a video still processing
 * `files.picker_media_not_ready` (ask again later), one Google failed to process `files.picker_media_failed`, a refused
 * token `files.picker_unauthorized`, a base URL past its 60 minutes `files.picker_url_expired` (list the session again
 * for a fresh one), a URL outside Google's media hosts `files.picker_url_not_allowed`, past `timeoutMs`
 * `files.picker_timeout`, any other answer `files.picker_failed`, and the save's own codes. A storage failure
 * propagates, as with `saveFile`; nothing of a refused file is kept.
 */
export async function savePickedMediaItem(ctx: FilesContext, input: SavePickedMediaItemInput): Promise<SavePickedMediaItemResult> {
  const notReady = checkVideoReady(input.item);
  if (notReady !== null) return err(notReady);
  const timeoutMs = input.timeoutMs ?? PICKED_ITEM_DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) return err("files.invalid_input");
  const signal = AbortSignal.timeout(timeoutMs);
  const reached = await reachMedia(getPickedItemDownloadUrl(input.item), input, signal);
  if (!reached.ok) return reached;
  const response = reached.value;
  const answered = normalizeContentType(response.headers.get("content-type") ?? "");
  const contentType = answered ?? normalizeContentType(input.item.mimeType ?? "") ?? DEFAULT_CONTENT_TYPE;
  // `response.body` was checked above: a 2xx answer without a body is refused.
  const body = response.body as ReadableStream<Uint8Array>;
  try {
    return await saveFile(ctx, {
      ownerId: input.ownerId,
      body,
      name: input.item.filename ?? PICKED_ITEM_DEFAULT_NAME,
      contentType,
      ...(input.kind === undefined ? {} : { kind: input.kind }),
      ...(input.expiresAt === undefined ? {} : { expiresAt: input.expiresAt }),
      ...(input.ttlSeconds === undefined ? {} : { ttlSeconds: input.ttlSeconds }),
    });
  } catch (error) {
    // The body broke off on its way (the time limit, a dropped connection): no file was kept. A storage failure is
    // the caller's to see.
    if (signal.aborted) return err("files.picker_timeout");
    if (error instanceof TypeError) return err("files.picker_failed");
    throw error;
  }
}
