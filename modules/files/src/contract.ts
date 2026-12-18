// Result types and error codes of the files module. No user-facing copy here: an app translates codes through
// `messages` (docs/02-module-standard.md §6).

/** The link keyring cannot sign: a configuration problem, never fixed by retrying. */
export type FilesKeyErrorCode =
  /** `SOFTURE_FILES_LINK_KEYS` is not set. */
  | "files.link_key_missing"
  /** `SOFTURE_FILES_LINK_KEYS` is set but is not a list of `<id>:<base64 32 bytes>`. */
  | "files.link_key_invalid";

/** Why `saveFile` refused a file. */
export type FilesSaveErrorCode =
  /** The input breaks a rule: an empty owner, a malformed kind or content type, an expiry in the past. */
  | "files.invalid_input"
  /** The file is larger than `maxFileBytes`. */
  | "files.too_large"
  /** Saving it would take the owner above `quotaBytesPerOwner`. */
  | "files.quota_exceeded"
  /** The storage would keep less than `health.minFreeBytes` free; nothing was written. */
  | "files.storage_full";

/** Why a file could not be read, deleted or linked. */
export type FilesLookupErrorCode =
  /** No live file has this id (unknown, another owner's, deleted or expired). */
  | "files.not_found"
  /** The asked range starts at or after the end of the file. */
  | "files.range_not_satisfiable";

/** Why an upload session could not be created or finalized. */
export type FilesUploadErrorCode =
  /** The declared media type is not in `uploads.contentTypes`. */
  | "files.content_type_not_allowed"
  /** The owner already has `uploads.maxOpenPerOwner` open sessions. */
  | "files.too_many_uploads"
  /** Not every chunk has arrived yet. */
  | "files.upload_incomplete"
  /** The bytes that arrived do not match the declared SHA-256. */
  | "files.checksum_mismatch"
  /** The storage has no space left for a chunk (`507`). */
  | "files.storage_full"
  /** The storage or the database failed while a chunk was stored (`500`). */
  | "files.storage_failed"
  /** The client cut the chunk's body before it arrived (`499`; the client has hung up and never reads it). */
  | "files.request_aborted";

/** Why `saveFileFromUrl` could not fetch a file (it also answers the save's and `files.content_type_not_allowed`). */
export type FilesDownloadErrorCode =
  /** The URL is not an https URL on the default port, or a redirect leads to plain http. */
  | "files.url_not_allowed"
  /** The host resolves to a private, loopback or otherwise blocked address (the SSRF guard), or a redirect names another port. */
  | "files.url_blocked"
  /** The server answered a status other than 2xx, the connection failed or the body did not decode. */
  | "files.download_failed"
  /** The download, every redirect and the body included, took longer than its time limit. */
  | "files.download_timeout";

/** Why a Google Photos Picker call or a picked item's download failed (`@softure-ai/files/server`, photos-picker.ts). */
export type FilesPickerErrorCode =
  /** The token was refused (expired or revoked): refresh it, or ask the user to connect again. */
  | "files.picker_unauthorized"
  /** The session is gone (expired, deleted, or another user's). */
  | "files.picker_session_not_found"
  /** The items were listed before the user finished picking. */
  | "files.picker_not_picked"
  /** A picked video is still being processed by Google: ask again later. */
  | "files.picker_media_not_ready"
  /** Google could not process a picked video: it cannot be downloaded. */
  | "files.picker_media_failed"
  /** A base URL is past its 60 minutes: list the session again for a fresh one. */
  | "files.picker_url_expired"
  /** A base URL or a redirect leads outside Google's media hosts, so the token is not sent there. */
  | "files.picker_url_not_allowed"
  /** The call or the download took longer than its time limit. */
  | "files.picker_timeout"
  /** Any other refusal: a server error, a broken connection, an answer that does not read. */
  | "files.picker_failed";

/** Why `archiveFile` or `restoreFile` could not move a file (it also answers `files.not_found`). */
export type FilesArchiveErrorCode =
  /** The app gave no `archive` storage to `files(...)`, so nothing moves. */
  | "files.archive_not_configured"
  /** A copy failed or did not answer the file's size and SHA-256; the file stays where it was. */
  | "files.archive_failed";

export type FilesErrorCode =
  | FilesKeyErrorCode
  | FilesSaveErrorCode
  | FilesLookupErrorCode
  | FilesUploadErrorCode
  | FilesDownloadErrorCode
  | FilesPickerErrorCode
  | FilesArchiveErrorCode;

/** Where a file's bytes live: the main storage, or the archive storage (`files({ archive })`). */
export type FileTier = "main" | "archive";

/** A stored file as the app sees it. Never carries the storage key. */
export interface StoredFile {
  readonly id: string;
  /** The account the file belongs to (an auth user id, or any id the app keeps). */
  readonly ownerId: string;
  /** Lowercase hex SHA-256 of the content. */
  readonly sha256: string;
  readonly size: number;
  readonly contentType: string;
  /** The name it was saved under, sanitised: no folders, no control characters, at most 255 characters. */
  readonly name: string;
  /** The app's own category (`input`, `output`, `export`). */
  readonly kind: string;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
  /** Where its bytes live: `main` until `archiveFile` moves it to the archive storage. */
  readonly tier: FileTier;
}

/** An inclusive byte range, both ends within the file. */
export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

/** A public link to a file. */
export interface FileLink {
  /** The absolute URL on the app's origin. */
  readonly url: string;
  /** The path part, `/f/<id>/<expiry>/<signature>/<name>`. */
  readonly path: string;
  readonly expiresAt: Date;
}

/** Where an upload session stands: `open` (chunks missing), `complete` (every chunk arrived), `finalized`, `expired`. */
export type UploadState = "open" | "complete" | "finalized" | "expired";

/** A new upload session, as `createUpload` answers it. */
export interface CreatedUpload {
  readonly uploadId: string;
  /** The absolute URL the client sends the chunks to; it is the only secret the client needs. */
  readonly uploadUrl: string;
  /** The bytes of every chunk but the last. */
  readonly chunkSize: number;
  readonly chunkCount: number;
  readonly expiresAt: Date;
}

/** An upload session as its owner and the upload route see it. */
export interface UploadStatus {
  readonly uploadId: string;
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
  readonly chunkSize: number;
  readonly chunkCount: number;
  /** The byte ranges that arrived, merged and in order. */
  readonly received: readonly ByteRange[];
  readonly receivedBytes: number;
  /** The indices of the chunks still to send, in order. */
  readonly missingChunks: readonly number[];
  readonly state: UploadState;
  /** The stored file, once finalized. */
  readonly fileId: string | null;
  readonly expiresAt: Date;
}
