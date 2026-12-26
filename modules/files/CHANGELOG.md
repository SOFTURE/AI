# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/files`. When an app has run a version
in production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.14.5

- `findFiles(ctx, ids, { ownerId? })` reads the live files among `ids` in one statement, as a `Map` by id, with
  `findFile`'s rule: a missing, deleted, expired, another owner's or non-uuid id has no entry, and no id sends no
  statement. At most `MAX_FIND_FILES` (1,000) ids; more throw a `RangeError`.
- `saveFiles(ctx, inputs)` saves several files of one owner, all or none, answered in the order given: each body
  streams as in `saveFile`, then one transaction with one advisory lock, one dedupe read and one quota check for the
  batch's total inserts every row. Every input is checked before a byte is written (files of several owners answer
  `files.invalid_input`); any refusal or failure deletes every blob the batch wrote. With `dedupe` a copy of stored
  content, or of an earlier file in the batch, answers that row. At most `MAX_SAVE_FILES` (100) files. Three saves of
  one job go from 21 statements (on node-postgres) to at most 7, whatever the number of files.

## 0.14.4

- `savePickedMediaItem` takes an optional `onProgress`, which hears every chunk of the item's body as it arrives
  (`PickedItemProgress`: `receivedBytes`, and `totalBytes` from the answer's `content-length`, null without one), so an
  app can show how far a long video got. The caller throttles what it stores; a throw stops the download and keeps no
  file. Nothing changes for a caller without it.

## 0.14.3

- A Google Photos pick arrives: Google leaves `pickerUri` out of a session's answer once the user finished picking,
  and `getPickerSession` refused that answer as `files.picker_failed`, so an app polling the session never saw
  `mediaItemsSet: true` and waited forever. The client now reads the picked session.
  - `PickerSession.pickerUri` is `string | null` (null once picked). `createPickerSession` answers a
    `NewPickerSession`, whose `pickerUri` is always a string, and fails with `files.picker_failed` when Google gives
    a new session without it. An app that reads `pickerUri` of a polled session handles null.
  - The fake Picker (`@softure-ai/files/testing`) answers a picked session without `pickerUri`, as Google does.

## 0.14.2

- A full disk no longer takes the whole app down: under `health.minFreeBytes` free the health check stays healthy by
  default (`health.lowSpace: "refuse-writes"`), so the app keeps answering reads, and `saveFile` and `createUpload`
  refuse new writes with `files.storage_full` before writing anything (an upload needs room for its whole size plus
  the floor). Before, the check failed with `files.storage_low_space`, the app went unhealthy and a proxy that routes
  only to healthy containers answered every request with an error, reads included.
  - `health.lowSpace: "unhealthy"` keeps the old health answer. A driver without `check`, an unknown free size or a
    storage that takes no write is never refused here: the write's own error stays the answer.
  - `FilesSaveErrorCode` gains `files.storage_full` (copy already in `messages`); a caller that switches on the code
    adds the case.

## 0.14.1

- No change to the package: 0.14.0's release run stopped on an unrelated test of `@softure-ai/mcp-access` (fixed in
  the same pull request), so 0.14.0 never reached npm. This version carries 0.14.0's archive storage.

## 0.14.0

- An archive storage: `files({ archive })` takes a second driver (an S3 bucket beside the local disk), and
  `archiveFile` / `restoreFile` in `@softure-ai/files/server` move a file between the two. Each move copies the bytes,
  reads the copy back against the file's size and SHA-256, then switches the row's new `tier` column and only then
  deletes the old copy; a failed or mismatched copy answers `files.archive_failed` and the file stays where it was.
  Reads, links, the owner's view, deletes, the prune and the privacy deletion follow the file's tier.
- The quota (`quotaBytesPerOwner`, `getOwnerUsage`) counts files in the main storage only: an archived file frees its
  bytes from the owner's quota, and a restore that would pass it is not refused.
- `StoredFile.tier` (`main` or `archive`); new codes `files.archive_not_configured` and `files.archive_failed`
  (`FilesArchiveErrorCode`) with their English copy; `getTierStorage(config, tier)`.
  - Migrate: run the migrations (`0003_add_files_tier.sql` adds `tier`, `main` for every existing file). A test or
    fake that builds a `StoredFile` by hand adds `tier: "main"`. Without `archive` nothing changes.

## 0.13.0

- The upload route answers a chunk it cannot store instead of throwing (the framework answered every such throw as
  `500`, a client's cut body included): `507` `files.storage_full` when the storage is out of space (`ENOSPC`,
  `EDQUOT`), `499` `files.request_aborted` when the client cut the body, `500` `files.storage_failed` for any other
  fault; a status read (`GET`, `HEAD`) that fails answers `500` too. The new codes are in `FilesUploadErrorCode` with
  their English copy.
- `files({ logger })`: every such 5xx writes one ERROR line, a cut body one INFO line, through the app's logger (an
  `@softure-ai/observability` `createLogger("files")` fits as it is; `consoleFilesLogger` without one), with
  `operation`, `uploadId`, `chunkStart`, `code`, `http.response.status_code` and the `error`; never the signed URL.
  An upload URL that cannot be checked (a missing or malformed key) is logged through it too.
- `sendUpload` answers `507` with `files.storage_full` at once, without retries (it answered `files.network` after
  every retry).
  - Migrate: nothing. To see the lines in the log backend, pass `logger: createLogger("files")` to `files(...)`; show
    `files.storage_full` to the person who uploads.

## 0.12.0

- A Google Photos Picker client in `@softure-ai/files/server`: `createPickerSession`, `getPickerSession`,
  `listPickedMediaItems` (every page, at most 2000 items) and `deletePickerSession`, and `savePickedMediaItem`, which
  streams one picked item from its base URL (`=dv` for a video once Google's processing is `READY`, `=d` for a photo)
  into `saveFile` with the user's bearer token. The token goes only to https hosts under `googleusercontent.com`,
  redirects included (followed by hand). Every failure is a code: the new `FilesPickerErrorCode` (`files.picker_*`),
  with its English copy.
- `createFakePhotosPicker` in `@softure-ai/files/testing`: sessions, the paged listing, the bytes, stale base URLs, a
  video still processing, injected failures, a served picker page for a browser, and `isAccessTokenValid` to accept
  the tokens an OAuth fake issued.
  - Migrate: nothing.

## 0.11.0

- `sendUpload` takes `adaptConcurrency` (off by default), `startConcurrency` and `onConcurrency`: the chunks in flight
  follow the link between 1 and `concurrency`. A cut halves the limit once per round of requests, `limit` chunks
  delivered in a row raise it by one, and a lane over the lowered limit hands its cut chunk back to the queue instead
  of spending its retries. On a thin phone uplink a fixed six requests shared too little bandwidth for any of them to
  arrive within the proxy's read timeout, so every one was cut and nothing got through.
- `startSlowLink` takes `linkBytesPerSecond`: a rate the whole link shares among every body in flight.
  - Migrate: nothing; without the options a send runs as before. A phone app sets `adaptConcurrency: true` and keeps
    the last `onConcurrency` limit for the next send.

## 0.10.0

- Fix: `createUploadStore`'s `setSession` no longer writes the file's record again. Sessions live in their own object
  store (database version 2; a version-1 database is upgraded and keeps its uploads and their sessions). In Safari a
  `File` read from IndexedDB stops being readable once its record is written again, so a restored upload that got a
  new session had every chunk request cancelled before its body left, and the list stalled on it. `setSession` on a
  record `list` cannot read now answers `true` (the record is there); `save` resets the session of an id saved again.
- `sendUpload` takes `requestTimeoutMs` (none by default): a request unanswered past it counts as a network cut and
  goes again after `retryDelaysMs`, then answers `files.network`. A phone that suspends the page can leave a request in
  flight that never settles; without a limit the send (and an upload list waiting on it) hung for good. The send gives
  up such a request even when the `fetch` ignores its abort signal.
- `startSlowLink` takes `stallPuts`: PUTs read whole and never answered, counted in `stats.stalled`.
  - Migrate: nothing; without the option a send runs as before. A phone app sets it a little above its proxy's read
    timeout.

## 0.9.0

- `startSlowLink` in `@softure-ai/files/testing`: a local HTTP server in front of an upload route that adds a round
  trip, reads each body no faster than a set rate, answers `502` and closes a body still arriving after a read timeout,
  and cuts chosen PUTs halfway, with counts of what happened. An app tests its uploads over a phone's network with it.
  - Migrate: nothing.

## 0.8.0

- `sendUpload` takes `concurrency` (chunks sent at the same time, 1 by default) and `retryDelaysMs` (waits before each
  new attempt at a request the network cut: a failed fetch, `408`, `429`, `5xx`; none by default). On a link with a long
  round trip a few chunks in parallel carry several times more than one, and a cut chunk goes again instead of failing
  the upload. The first failure stops the chunks still in flight. `408` now answers `files.network` (was
  `files.upload_rejected`).
  - Migrate: nothing; without the options a send runs as before, one chunk at a time, in order.

## 0.7.0

- `createUploadStore({ database })` in `@softure-ai/files/client` keeps the files of an upload list and their sessions
  in IndexedDB (`save`, `setSession`, `list` oldest first with each `File` rebuilt with its name, type and date,
  `remove`, `clear`), so a page that was reloaded or killed (a phone that put the installed app away) resumes the list
  without the user picking the files again. It never throws: without IndexedDB, on a full quota or a broken database it
  answers `false` or an empty list and warns on the console, and the upload runs on without persistence.
  - Migrate: nothing. An app that uses it registers the database for sign-out:
    `registerDeviceData({ indexedDb: [{ database }] })` (`@softure-ai/pwa`).

## 0.6.1

- `uploads.maxOpenPerOwner` defaults to 20 (was 5): an assistant or a browser that uploads a batch from a phone (a
  dozen clips and a cover) no longer gets `files.too_many_uploads` on the sixth file. The limit, its range (1..1000),
  the expiry of stale sessions and the quota check are unchanged.
  - Migrate: nothing; an app that wants the old bound sets `uploads: { maxOpenPerOwner: 5 }`.

## 0.6.0

- `setFileExpiry(ctx, fileId, { ownerId?, expiresAt })` in `./server`: changes a live file's expiry after it was
  saved (`null` keeps it until it is deleted; a date after the file was saved, even a past one, lets `pruneFiles` take
  it then) and answers the updated `StoredFile`, or `files.not_found` for another owner's, a deleted, an expired or an
  unknown file. For an app whose retention depends on facts it learns after the upload.
  - Migrate: nothing.

## 0.5.3

- `createFakeS3({ bucket, accessKeyId, secretAccessKey, basePath?, isWritable? })` in `./testing`: an S3-compatible
  bucket in memory over `fetch` (or `handle(request)` behind a local server) that checks each request's SigV4
  signature; ListObjectsV2 with prefix, pages and continuation tokens, GetObject with `If-Match` and a range, and with
  `isWritable` PutObject, HeadObject and DeleteObject. `put`, `remove`, `fail(operation, status)` and `calls` let a
  test seed objects, inject failures and count requests. Moved from an adopting app's tests.
  - Migrate: nothing; an app with its own fake bucket can drop it for this one.

## 0.5.2

- `./jobs` is declared Workers-safe (`softure.workers`, runtime-providers RP-4): its handlers run from the
  Workers Cron Trigger of `@softure-ai/jobs/workers` as well as from the Node worker.
  - Migrate: nothing.

## 0.5.1

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./client`, `./server`, `./next`, `./mcp` are declared Workers-safe (`softure.workers`). Request-path code reaches the database through
  `@softure-ai/db/request` (db `^0.1.15`); the CLI keeps the root entry.
- On Workers `createLocalStorage` throws, naming `createS3Storage` (R2 through the S3 driver), and
  `saveFile({ path })` throws: a Worker has no server disk, so a caller passes the bytes as `body`.
  - Migrate: nothing.

## 0.5.0

- `saveFileFromUrl(ctx, { ownerId, url, name?, contentType?, contentTypes?, kind?, expiresAt? | ttlSeconds?,
  timeoutMs? })` (#1257): saves a file from an `https:` URL through `@softure-ai/security`'s `downloadGuardedFile`
  (the SSRF guard on every hop, `https:` and port 443 only, one time limit), streamed into `saveFile` with its size cap,
  quota, dedupe and expiry. New codes `files.url_not_allowed`, `files.url_blocked`, `files.download_failed`,
  `files.download_timeout` (type `FilesDownloadErrorCode`) with English messages; a media type outside `contentTypes`
  is `files.content_type_not_allowed`. Needs `@softure-ai/security` 0.2.7 or newer.
- Migration: none; an app that translates every code adds the four new ones to its dictionary.

## 0.4.1

- Fix: the browser upload page sends the file again from an app's minified production build. The page inlined
  `sendUpload.toString()` and then called `sendUpload(...)`, but a minifier renames the function (`async function
  l(...)`), so pressing Upload threw `ReferenceError: sendUpload is not defined` and nothing was sent. The page now
  binds the inlined source to its own name (`const sendUpload = (...)`). Tests bundle and minify the page module with
  esbuild and run its script in a `vm` context and in Chromium against the upload route.
- Migration: none; bump the package.

## 0.4.0

- The `files.prune` job logs every run (#1192): one line `files.prune finished` with `removed`, `freedBytes`,
  `failedFiles`, `deletedUploads`, `failedUploads` and, when at most 10 files went, their ids as `fileIds` (also
  `removed=0 freedBytes=0` for an empty run). `createFilesJobHandlers({ logger })` takes any logger with `info`
  (`createLogger("files")` from `@softure-ai/observability` as it is); `filesJobHandlers` logs to the console.
- `PruneFilesReport.removedFileIds`: the ids of the first `PRUNE_REPORT_MAX_FILE_IDS` (10) removed files.
- Migration: none. A test that compares a whole `pruneFiles` report with `toEqual` adds `removedFileIds`.

## 0.3.0

- `serveStoredFile(ctx, fileId, request, { ownerId, disposition? })` in `/server` and `createStoredFileRoute({ getOwnerId })`
  in `/next` (#993): the signed-in owner gets a stored file with the answer of a link (`GET`, `HEAD`, single byte
  ranges, the same headers, one `404` for anything missing or another owner's), `inline` by default, with no link to
  mint. The route sits behind the app's sign-in guard (README §4.4). `serveFileLink` answers as before.
- Migration for an app that mints a link for its own viewing, or that rebuilt the answer from `findFile`, `openFile`
  and `parseRangeHeader`: mount `createStoredFileRoute` under a guarded prefix and point the player or image at
  `/<prefix>/<file id>`; drop the link minting or the copied answer.
- A browser client, `@softure-ai/files/client` (#988): `sendUpload(file, { uploadUrl, signal, onProgress, fetch })`
  reads the session's `HEAD`, sends only the missing chunks in order with `Content-Range`, reports
  `{ sentBytes, totalBytes }`, honours an `AbortSignal` and answers a `Result` (`files.upload_expired`,
  `files.upload_rejected`, `files.network`, `files.upload_aborted`). `createUploadQueue({ open, finalize })` keeps an
  upload list whose items theme-notion's `UploadItem` takes as they are, with `add`, `retry`, `pause`, `resume`,
  `remove`, `getItems` and `subscribe` (for `useSyncExternalStore`). An app that carries its own chunk loop can drop it.
- The upload page runs the same `sendUpload` (inlined) and says when its link has expired (`uploadPage.expired`).
- New messages for the client's codes: `errors.files.upload_expired`, `upload_rejected`, `network`, `upload_aborted`.
- `registerFileUploadTools` takes `onFinalized(file, ctx)` (#987): it runs after every successful `finalize_upload`,
  a repeated one included, and its returned fields join the answer; a returned `err(code)` answers that code. Also
  `descriptions` (the served text of both tools, defaults exported as `FILE_UPLOAD_TOOL_DESCRIPTIONS`) and `hints`
  (the text answered for an error code). Without them the tools answer as in 0.2.0.
- Migration for an app that wraps the server to replace the finalize handler or the descriptions: drop the wrapper and
  pass `onFinalized` (its step after `finalizeUpload`, made idempotent), `descriptions` and `hints` instead.

## 0.2.0

- Resumable uploads from clients (#949): table `files.uploads` (migration 0002), `createUpload` (a signed upload URL
  under the link keyring, limits `uploads.chunkBytes` 64 MiB, `uploads.ttlSeconds`, `uploads.maxOpenPerOwner`,
  `uploads.contentTypes`, `maxFileBytes` and the quota checked up front), `getUpload`, `writeUploadChunk` and
  `finalizeUpload` (every chunk, size and optional SHA-256 checked, saved like `saveFile`, idempotent).
- The upload route `serveUploadRoute` (`app/u/[...upload]/route.ts`, `GET`, `HEAD`, `PUT`): chunked with
  `Content-Range`, resumable through `HEAD` and the JSON status, streamed with a cap, a browser upload page, and the
  `files-upload` rate limit bucket (`FILES_RATE_LIMIT_BUCKETS`) when the security module is on. Keep `/u` outside the
  sign-in guard and add an edge bypass for it, as for `/f`.
- `@softure-ai/files/mcp`: `registerFileUploadTools` (`create_upload` with a ready `curl` loop, `finalize_upload`),
  `FILE_UPLOAD_MCP_TOOLS` for the catalog, `buildCurlUploadScript`. `@modelcontextprotocol/server` is a new optional
  peer.
- `pruneFiles` also removes expired upload sessions with their chunks (`deletedUploads`, `failedUploads` in its
  report); the privacy export lists open sessions (`uploads`), the deletion removes them (`deletedUploads`,
  `pendingUploads`).
- New dependency `@softure-ai/security` (the rate limit), new error codes `files.content_type_not_allowed`,
  `files.too_many_uploads`, `files.upload_incomplete`, `files.checksum_mismatch` with their messages.

## 0.1.2

- No code change: the first release through the package's npm trusted publisher (OIDC), without `NPM_TOKEN`.

## 0.1.1

- The content of 0.1.0, which was never published: its release stopped at the gates (ESLint ran out of memory in
  `release.yml`) before publishing, and a tag is never moved.

## 0.1.0

- First version (#888): the module `files` with the table `files.files` (owner, SHA-256, size, content type,
  sanitised name, kind, expiry, soft delete, link generation); `saveFile` from a stream or a path, hashed and counted
  while written, never buffered, with `maxFileBytes`, a per-owner quota under an advisory lock and opt-in dedupe;
  `findFile`, `openFile` (byte ranges), `listFiles`, `deleteFile`, `getOwnerUsage`; storage drivers
  `createLocalStorage` (atomic rename, free space for the health check) and `createS3Storage` (SigV4, multipart
  uploads; R2, MinIO, Garage, AWS); public links `createFileLink` / `revokeFileLinks` signed with
  `SOFTURE_FILES_LINK_KEYS`, served by `serveFileLinkRoute` (`GET`, `HEAD`, `206` and `416`, `Content-Disposition`,
  `Cache-Control: private, no-store`, one `404` for every dead link); `pruneFiles` and the hourly `files.prune` job;
  a privacy contributor; a health check; `/testing` with an in-memory driver and link checks.
