// What the upload route answers and logs when storing a chunk or reading a session throws: a full storage is `507`,
// a body the client cut is `499`, anything else `500`. Every 5xx writes one ERROR line, an abort one INFO line, each
// naming the operation, the upload and (for a chunk) its first byte; never the URL, whose last part is a signature.
import type { FilesLogger } from "../logger.js";

/** The route's operations, as the log lines name them. */
export type UploadOperation = "upload.put_chunk" | "upload.read_status";

/** The typed answer of a fault the route caught. */
export type UploadFailureCode = "files.storage_full" | "files.storage_failed" | "files.request_aborted";

export const UPLOAD_FAILURE_STATUS: Readonly<Record<UploadFailureCode, number>> = {
  "files.storage_full": 507,
  "files.storage_failed": 500,
  "files.request_aborted": 499,
};

export interface UploadFailure {
  readonly operation: UploadOperation;
  readonly uploadId: string;
  /** The chunk's first byte (`Content-Range` start; 0 for a whole-file body); absent for a status read. */
  readonly chunkStart?: number;
  readonly error: unknown;
  /** Whether the request's own signal fired: the client went away. */
  readonly isRequestAborted: boolean;
}

/** Classifies the fault, writes its one log line and answers its code. */
export function reportUploadFailure(failure: UploadFailure, logger: FilesLogger): UploadFailureCode {
  const code = classifyUploadFailure(failure);
  const fields = {
    operation: failure.operation,
    uploadId: failure.uploadId,
    ...(failure.chunkStart === undefined ? {} : { chunkStart: failure.chunkStart }),
    code,
    "http.response.status_code": UPLOAD_FAILURE_STATUS[code],
    error: failure.error,
  };
  if (code === "files.request_aborted") logger.info("upload chunk aborted by the client", fields);
  else if (code === "files.storage_full") logger.error("upload chunk refused: the storage is full", fields);
  else logger.error("upload request failed", fields);
  return code;
}

function classifyUploadFailure(failure: UploadFailure): UploadFailureCode {
  if (isStorageFull(failure.error)) return "files.storage_full";
  if (failure.isRequestAborted || isClientAbort(failure.error)) return "files.request_aborted";
  return "files.storage_failed";
}

/** `ENOSPC` from the disk, or an object store's out-of-space answer (S3 `EntityTooLarge` is a client error, not this). */
function isStorageFull(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  return code === "ENOSPC" || code === "EDQUOT" || /\bENOSPC\b|no space left on device/i.test(error.message);
}

/** The shapes a cut request body takes in Node and in Next.js (the same list as observability's `isClientAbortError`). */
function isClientAbort(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { message, code, name } = error as { message?: unknown; code?: unknown; name?: unknown };
  return (
    name === "AbortError" ||
    name === "ResponseAborted" ||
    code === "ECONNRESET" ||
    code === "ERR_STREAM_PREMATURE_CLOSE" ||
    message === "aborted" ||
    message === "The destination stream closed early."
  );
}
