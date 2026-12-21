// A Google Photos Picker API client (https://developers.google.com/photos/picker): the user picks items in Google
// Photos and the app reads only those. A session gives a `pickerUri` the user opens in a new tab (never an iframe;
// `/autoclose` closes the tab once the user is done); the app polls the session at its `pollingConfig` until
// `mediaItemsSet`, lists the picked items, and downloads each one's bytes from its `baseUrl` with the user's bearer
// token (`savePickedMediaItem`, photos-picker-save.ts). The OAuth token comes from the caller (an app keeps it with
// `@softure-ai/connections`); every answer is narrowed with a schema at the boundary, and every failure is a code.
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import { z } from "zod";
import type { FilesPickerErrorCode } from "../contract.js";

/** The Picker API's root. */
export const PHOTOS_PICKER_API_URL = "https://photospicker.googleapis.com/v1";

/** The only OAuth scope the Picker API needs: the picked items, never the library. */
export const PHOTOS_PICKER_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";

/** Google's limit on the items of one session. */
export const PHOTOS_PICKER_MAX_ITEMS = 2000;

/** The time one API call may take when the caller gives none. */
export const PHOTOS_PICKER_DEFAULT_TIMEOUT_MS = 15_000;

/** The page size of `mediaItems.list` (Google's maximum). */
const LIST_PAGE_SIZE = 100;

/** How the client reaches the API: the user's token, and for tests another root and `fetch`. */
export interface PhotosPickerClient {
  /** The user's OAuth access token with {@link PHOTOS_PICKER_SCOPE}. */
  readonly accessToken: string;
  /** The API's root; {@link PHOTOS_PICKER_API_URL} by default. */
  readonly apiUrl?: string;
  /** `globalThis.fetch` by default. */
  readonly fetch?: typeof fetch;
  /** The time one call may take, in milliseconds; {@link PHOTOS_PICKER_DEFAULT_TIMEOUT_MS} by default. */
  readonly timeoutMs?: number;
}

/** A picking session as the app sees it. */
export interface PickerSession {
  readonly id: string;
  /**
   * The page the user picks on: open it in a new tab, with `/autoclose` appended to close it when done. Null once the
   * user finished picking: Google leaves it out of a picked session's answer.
   */
  readonly pickerUri: string | null;
  /** True once the user finished picking: the items can be listed. */
  readonly mediaItemsSet: boolean;
  /** When the session stops answering; null when Google gave none. */
  readonly expireTime: Date | null;
  /** How often to poll the session, in milliseconds; null when Google gave none. */
  readonly pollIntervalMs: number | null;
  /** How long polling makes sense from now, in milliseconds; null when Google gave none. */
  readonly pollTimeoutMs: number | null;
}

/** A session just started: it always carries the page the user picks on. */
export interface NewPickerSession extends PickerSession {
  readonly pickerUri: string;
}

/** A video's processing on Google's side: its bytes can be downloaded only once `READY`. */
export type PickedVideoStatus = "READY" | "PROCESSING" | "FAILED" | "UNSPECIFIED";

/** One picked item. */
export interface PickedMediaItem {
  readonly id: string;
  readonly type: "PHOTO" | "VIDEO" | "TYPE_UNSPECIFIED";
  /** When the item was created (shot), as Google keeps it; null when Google gave none. */
  readonly createTime: Date | null;
  /** The bytes' address without a suffix; valid for 60 minutes after the listing. */
  readonly baseUrl: string;
  readonly mimeType: string | null;
  readonly filename: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly cameraMake: string | null;
  readonly cameraModel: string | null;
  /** A video's frame rate and processing; null for a photo. */
  readonly video: { readonly fps: number | null; readonly status: PickedVideoStatus } | null;
}

export type PhotosPickerResult<T> = Ok<T> | Err<FilesPickerErrorCode | "files.invalid_input">;

/** Google's duration (`"5s"`, `"1.5s"`) in milliseconds; null when it does not read. */
export function parseGoogleDuration(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(value);
  return match === null ? null : Math.round(Number(match[1]) * 1000);
}

function parseTime(value: string | undefined): Date | null {
  if (value === undefined) return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time;
}

function toNumber(value: number | string | undefined): number | null {
  if (value === undefined) return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

const sessionSchema = z.object({
  id: z.string().min(1),
  // Google leaves the page out once the user finished picking (`mediaItemsSet: true`).
  pickerUri: z.url().optional(),
  mediaItemsSet: z.boolean().optional(),
  expireTime: z.string().optional(),
  pollingConfig: z.object({ pollInterval: z.string().optional(), timeoutIn: z.string().optional() }).optional(),
});

const numeric = z.union([z.number(), z.string()]).optional();

const mediaItemSchema = z.object({
  id: z.string().min(1),
  createTime: z.string().optional(),
  type: z.enum(["PHOTO", "VIDEO", "TYPE_UNSPECIFIED"]).catch("TYPE_UNSPECIFIED"),
  mediaFile: z.object({
    baseUrl: z.url(),
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    mediaFileMetadata: z
      .object({
        width: numeric,
        height: numeric,
        cameraMake: z.string().optional(),
        cameraModel: z.string().optional(),
        videoMetadata: z
          .object({
            fps: numeric,
            processingStatus: z.enum(["READY", "PROCESSING", "FAILED", "UNSPECIFIED"]).catch("UNSPECIFIED").optional(),
          })
          .optional(),
      })
      .optional(),
  }),
});

const listSchema = z.object({ mediaItems: z.array(z.unknown()).optional(), nextPageToken: z.string().optional() });

function toSession(value: z.infer<typeof sessionSchema>): PickerSession {
  return {
    id: value.id,
    pickerUri: value.pickerUri ?? null,
    mediaItemsSet: value.mediaItemsSet === true,
    expireTime: parseTime(value.expireTime),
    pollIntervalMs: parseGoogleDuration(value.pollingConfig?.pollInterval),
    pollTimeoutMs: parseGoogleDuration(value.pollingConfig?.timeoutIn),
  };
}

function toMediaItem(value: z.infer<typeof mediaItemSchema>): PickedMediaItem {
  const metadata = value.mediaFile.mediaFileMetadata;
  const video = metadata?.videoMetadata;
  return {
    id: value.id,
    type: value.type,
    createTime: parseTime(value.createTime),
    baseUrl: value.mediaFile.baseUrl,
    mimeType: value.mediaFile.mimeType ?? null,
    filename: value.mediaFile.filename ?? null,
    width: toNumber(metadata?.width),
    height: toNumber(metadata?.height),
    cameraMake: metadata?.cameraMake ?? null,
    cameraModel: metadata?.cameraModel ?? null,
    video: value.type === "VIDEO" ? { fps: toNumber(video?.fps), status: video?.processingStatus ?? "UNSPECIFIED" } : null,
  };
}

/** One call's answer: the parsed JSON (null for an empty body), or why there is none. */
type CallResult = Ok<unknown> | Err<FilesPickerErrorCode>;

/** The code of a refused call: 401 a refused token, 404 a gone session, `FAILED_PRECONDITION` a session not picked yet. */
async function readRefusal(response: Response): Promise<FilesPickerErrorCode> {
  if (response.status === 401) return "files.picker_unauthorized";
  if (response.status === 404) return "files.picker_session_not_found";
  const text = await response.text().catch(() => "");
  if (response.status === 400 && text.includes("FAILED_PRECONDITION")) return "files.picker_not_picked";
  return "files.picker_failed";
}

function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47) end -= 1;
  return url.slice(0, end);
}

async function callApi(client: PhotosPickerClient, method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<CallResult> {
  const fetcher = client.fetch ?? globalThis.fetch;
  const root = trimTrailingSlashes(client.apiUrl ?? PHOTOS_PICKER_API_URL);
  const signal = AbortSignal.timeout(client.timeoutMs ?? PHOTOS_PICKER_DEFAULT_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(`${root}${path}`, {
      method,
      signal,
      headers: { authorization: `Bearer ${client.accessToken}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    // A refused connection or an abort: the code says which; nothing else of the error reaches the caller.
    return err(signal.aborted ? "files.picker_timeout" : "files.picker_failed");
  }
  if (!response.ok) return err(await readRefusal(response));
  const text = await response.text().catch(() => null);
  if (text === null) return err("files.picker_failed");
  if (text.trim() === "") return ok(null);
  try {
    return ok(JSON.parse(text) as unknown);
  } catch {
    return err("files.picker_failed");
  }
}

function readSession(answer: CallResult): PhotosPickerResult<PickerSession> {
  if (!answer.ok) return answer;
  const parsed = sessionSchema.safeParse(answer.value);
  return parsed.success ? ok(toSession(parsed.data)) : err("files.picker_failed");
}

/**
 * Starts a picking session; `maxItemCount` caps what the user may pick (1 to {@link PHOTOS_PICKER_MAX_ITEMS}). A new
 * session without the page to pick on is of no use: it fails with `files.picker_failed`.
 */
export async function createPickerSession(client: PhotosPickerClient, options: { readonly maxItemCount?: number } = {}): Promise<PhotosPickerResult<NewPickerSession>> {
  const { maxItemCount } = options;
  if (maxItemCount !== undefined && (!Number.isSafeInteger(maxItemCount) || maxItemCount < 1 || maxItemCount > PHOTOS_PICKER_MAX_ITEMS)) return err("files.invalid_input");
  const body = maxItemCount === undefined ? {} : { pickingConfig: { maxItemCount: String(maxItemCount) } };
  const created = readSession(await callApi(client, "POST", "/sessions", body));
  if (!created.ok) return created;
  const { pickerUri } = created.value;
  return pickerUri === null ? err("files.picker_failed") : ok({ ...created.value, pickerUri });
}

/** The session's state: poll it at `pollIntervalMs` until `mediaItemsSet`. */
export async function getPickerSession(client: PhotosPickerClient, sessionId: string): Promise<PhotosPickerResult<PickerSession>> {
  return readSession(await callApi(client, "GET", `/sessions/${encodeURIComponent(sessionId)}`));
}

/** Ends a session at Google once its items are downloaded (or it is abandoned); a session already gone counts as ended. */
export async function deletePickerSession(client: PhotosPickerClient, sessionId: string): Promise<PhotosPickerResult<undefined>> {
  const answer = await callApi(client, "DELETE", `/sessions/${encodeURIComponent(sessionId)}`);
  if (!answer.ok && answer.error !== "files.picker_session_not_found") return answer;
  return ok(undefined);
}

/**
 * Every item the user picked in the session, page after page (at most {@link PHOTOS_PICKER_MAX_ITEMS}). Each listing
 * gives fresh base URLs: list again to replace one past its 60 minutes. An item Google describes in a shape the
 * client does not read fails the listing (`files.picker_failed`).
 */
export async function listPickedMediaItems(client: PhotosPickerClient, sessionId: string): Promise<PhotosPickerResult<PickedMediaItem[]>> {
  const items: PickedMediaItem[] = [];
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({ sessionId, pageSize: String(LIST_PAGE_SIZE) });
    if (pageToken !== undefined) query.set("pageToken", pageToken);
    const answer = await callApi(client, "GET", `/mediaItems?${query.toString()}`);
    if (!answer.ok) return answer;
    const page = listSchema.safeParse(answer.value ?? {});
    if (!page.success) return err("files.picker_failed");
    for (const raw of page.data.mediaItems ?? []) {
      const item = mediaItemSchema.safeParse(raw);
      if (!item.success) return err("files.picker_failed");
      items.push(toMediaItem(item.data));
    }
    pageToken = page.data.nextPageToken === "" ? undefined : page.data.nextPageToken;
  } while (pageToken !== undefined && items.length < PHOTOS_PICKER_MAX_ITEMS);
  return ok(items);
}
