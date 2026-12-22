# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/files` (@softure-ai/files) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:37Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/files` (@softure-ai/files) |
| Model | claude-opus-5-5 |
| Cost | 1.0020 USD of a 15.00 USD budget |
| Tokens | input 36, output 9575, cache read 1380997, cache write 106838 |
| Turns | 36 |
| Files read | 28 |
| Status | complete |
| Findings | 0 critical, 0 warning, 2 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/files/src/next/stored-file-route.ts` | The package has no sign-in, password reset or session cookie code; Grep found no cookie, session or password handling in modules/files/src. The only session-related surface is createStoredFileRoute, which takes the owner from the app's getOwnerId and answers 404 when it is null. |
| oauth-flow | no surface | `modules/files/src/server/photos-picker.ts` | There is no authorization server or OAuth flow. The Google Photos Picker client only uses an access token that the caller passes in, and sends it to the fixed photospicker.googleapis.com API root. |
| token-scope | traced | `modules/files/src/mcp/index.ts`, `modules/files/src/server/links.ts`, `modules/files/src/server/keys.ts`, `modules/files/src/server/upload-tokens.ts`, `modules/files/src/server/uploads.ts`, `modules/files/src/server/files.ts`, `modules/files/src/server/serve.ts`, `modules/files/src/next/stored-file-route.ts`, `modules/files/src/server/archive.ts` | MCP tools register only when identity.canWrite is true, and finalize_upload passes ownerId to finalizeUpload, so another owner's upload reads as missing. Link and upload MACs are HMAC-SHA256 over every part, each with its own context string, compared with timingSafeEqual across all keys before any database read. The link generation is checked against the row, and the stored-file route filters by ownerId. |
| webhook-verification | no surface | - | No inbound webhook receiver exists in modules/files/src (Grep for webhook and signature-verify code found none). The only routes are the link, upload and stored-file routes. |
| command-injection | traced | `modules/files/src/mcp/index.ts` | No child_process in modules/files/src (only in a test). buildCurlUploadScript is text handed back to the assistant: it embeds only the server-built uploadUrl (appOrigin plus a uuid and MAC) in single quotes, and numeric chunk values. |
| ssrf | traced | `modules/files/src/server/save-from-url.ts`, `modules/files/src/server/photos-picker-save.ts`, `modules/files/src/server/photos-picker.ts`, `modules/files/src/server/s3-storage.ts` | saveFileFromUrl goes through security's downloadGuardedFile: https only, port 443 only, a guard on every redirect and a time limit. savePickedMediaItem follows redirects by hand and checks every hop against https *.googleusercontent.com before sending the bearer token. The S3 endpoint comes from config and fetch uses redirect: manual. |
| csrf | traced | `modules/files/src/server/serve-upload.ts`, `modules/files/src/next/upload-route.ts`, `modules/files/src/next/route.ts`, `modules/files/src/next/stored-file-route.ts` | The only state change reachable by HTTP is the upload PUT. It is authorized by the HMAC in the URL, not by cookies. The cookie-backed stored-file route and the link route answer only GET and HEAD and change nothing. |
| rate-limit | traced | `modules/files/src/server/serve-upload.ts`, `modules/files/src/server/serve.ts`, `modules/files/src/server/uploads.ts`, `modules/files/src/server/queries.ts`, `modules/files/src/server/storage-room.ts` | The upload route counts each request per session in the files-upload bucket when security is enabled. Open sessions are capped by maxOpenPerOwner under an advisory lock. The public link route has no limit, and open sessions do not count against the quota (both reported as suggestions). |
| secrets | traced | `modules/files/src/logger.ts`, `modules/files/src/server/upload-failures.ts`, `modules/files/src/server/keys.ts`, `modules/files/src/server/s3-storage.ts`, `modules/files/src/server/upload-page.ts`, `modules/files/src/server/privacy.ts`, `modules/files/src/server/health.ts` | Log lines carry codes, upload and file ids, and errorLogLabel(error), never the signed URL or key values. S3StorageError carries only the operation and status. Key parsing never echoes the value. The upload page escapes the name and JSON-encodes its config under a nonce CSP. The credentials in tests are fakes. |
| runtime-hardening | no surface | - | modules/files has no Dockerfile, compose file, CI workflow or host configuration (Glob over the package root, migrations and scripts). It is a library package. |

## Critical

None.

## Warnings

None.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-73939600 | security | rate-limit | `modules/files/src/server/serve.ts:37` | `serveFileLink` | The public link route has no rate limit, unlike the upload route | Attack path: anyone who holds a valid link, or a third party it was shared with, sends GET or HEAD requests to /f/<id>/<expiry>/<gen>.<mac>/<name> as often as they like. serveFileLink (line 37) checks the MAC and expiry, then runs findLiveRow and streams the file from storage (line 109) every time. Nothing counts the requests, while serveUpload in serve-upload.ts:98-110 counts every request in a security bucket. | One leaked or widely shared link can be used to pull the file again and again. That burns the app's egress and storage reads (S3 or R2 GET costs) and database queries until the link expires or is revoked. | When the security module is enabled, count each verified link request in its own bucket (for example `files-link`, keyed by file id and client IP) before findLiveRow. Answer 429 over the limit, and add the bucket to FILES_RATE_LIMIT_BUCKETS. |
| QR-530eccbe | security | other-security | `modules/files/src/server/uploads.ts:83` | `createUpload` | Open upload sessions are not counted against the owner's quota, so one owner can tie up many times their quota in parts | Attack path: a signed-in owner (or an MCP token with write access) calls createUpload up to maxOpenPerOwner times (20 by default), each with size = maxFileBytes. The quota check at line 83 adds only the new session's size to sumOwnerBytes (queries.ts:13-19, which counts live files only), never the other open sessions. hasStorageRoom at line 66 checks free space only against this one size. writeUploadChunk then stores every chunk as uploads/<id>/<n> with no further quota or space check. | One account can keep about 20 × maxFileBytes of chunk data on disk (10 GB with the README's 500 MiB cap) for the whole session TTL, up to 7 days, whatever its quota. It can repeat this after each prune and push the disk under the free-space floor, which makes saves fail for every user. | In the same locked transaction, add the declared sizes of the owner's open sessions (fileId null, not expired) to sumOwnerBytes before comparing with quotaBytesPerOwner. Also check hasStorageRoom against the sum of open sessions, not only the new one. |
