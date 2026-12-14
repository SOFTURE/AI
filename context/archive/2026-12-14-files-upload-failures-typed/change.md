---
change_id: files-upload-failures-typed
title: "files: an upload chunk the server cannot take gets a typed status, and every 5xx writes one log line"
status: archived
roadmap_item: null
branch: claude/files-upload-failures-typed
created: 2026-12-14
updated: 2026-12-14
archived_at: 2026-12-14
---

## Intent
A `PUT` to the upload route that cannot be stored is answered with a typed status instead of a thrown error: `507`
`files.storage_full` when the storage is out of space (`ENOSPC`), `499` `files.request_aborted` when the client cut
the body before it arrived, `500` `files.storage_failed` for any other fault. Every 5xx writes one ERROR line through
a logger the app passes in `files({ logger })` (an `@softure-ai/observability` `Logger` fits as it is; the console
without one) naming the operation, the upload, the chunk and the cause; an abort writes one INFO line. `sendUpload`
answers `507` with `files.storage_full` at once, without retries.

## Context
- Found by an adopting app (phone uploads over a thin link): 14 responses 500 on `PUT /u/[...upload]` in three days
  and no ERROR line. The route rethrew the body's abort, so Next answered 500 and its `onRequestError` logged the
  abort as INFO "request aborted by the client"; the route's own `console.error` never reaches the app's log backend.
- The same app now refuses heavy work on a full disk; a chunk written onto a full disk was the one path left that
  failed as a bare 500.

## Constraints
- Backwards compatible: `logger` is optional; the codes and statuses that existed keep their meaning.
- No request header, query or signature in a log line (the upload URL's signature is a credential).

## Notes
- Frame skipped: the cause is measured (the adopting app's Loki lines and request metric match one for one).
