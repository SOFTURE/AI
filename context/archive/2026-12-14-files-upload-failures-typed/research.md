# Research: files-upload-failures-typed

## How it works today
- `serveUpload` (`src/server/serve-upload.ts`) → `putChunk` → `writeUploadChunk` (`src/server/uploads.ts`), which
  streams the body into `storage.put`. A thrown error (body aborted, `ENOSPC`, a database fault) is logged with
  `console.error` and rethrown; the framework answers 500.
- Typed answers exist only for `files.not_found` 404, `files.invalid_range` 416, `files.chunk_length_mismatch` 400.
- `sendUpload` (`src/client/send-upload.ts`) retries `408`, `429` and every `5xx` (`retryDelaysMs`), then answers
  `files.network`; a full disk would be retried for nothing.
- The package has a logger shape already for its jobs (`FilesJobsLogger`, `info` only); the jobs module uses
  `info/warn/error` (`JobsLogger`), a subset of observability's `Logger`.
- `isClientAbortError` in `@softure-ai/observability/next` recognises Node's abort shapes: `ECONNRESET` "aborted",
  `ERR_STREAM_PREMATURE_CLOSE`, `ResponseAborted`. A web `Request` body that errors carries the same; `AbortError`
  when the request's signal fired.

## Evidence (adopting app, production, 2026-12-08..10 UTC)
- Request metric: 14 × 500 and 1914 × 200 on `/u/[...upload]` over three days.
- Loki: 17 INFO "request aborted by the client", `next.route=/u/[...upload]`, `outcome=client_aborted`, in the same
  hours; no other line names the route.

## Options
1. Catch in the route, classify, answer a status, log through an injected logger (chosen: smallest, no new dependency).
2. Depend on `@softure-ai/observability` in the package: refused, the jobs and files modules keep loggers injectable.

## Risks
- `499` is not a registered status; `Response` accepts 200..599 and the client never reads it (it hung up). It keeps
  aborts out of the 5xx alert and the error panel.
