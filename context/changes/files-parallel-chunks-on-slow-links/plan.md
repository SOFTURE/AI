# Plan: files-parallel-chunks-on-slow-links

## Approach
Lanes inside `sendUpload`: `concurrency` workers take the next missing chunk until none is left; an internal
`AbortController` follows the caller's signal and is aborted by the first failure so the other lanes stop. Each request
goes through one retry loop (`retryDelaysMs`, an abortable wait) for passing failures. Everything stays in the
function's body.

## Phases
1. **Sender (TDD).** `send-upload.ts`: `concurrency`, `retryDelaysMs`, `408` as a passing failure. Tests in
   `modules/files/tests/client.test.ts`: parallel lanes (at most `concurrency` in flight, every chunk once, progress
   ends at the size), odd concurrency values (0, 0.5, NaN, more than chunks), retry until through (thrown fetch, 408,
   503, 429), retries running out, a refusal never retried, abort during a retry wait, abort while a chunk is answered,
   first failure aborts the lanes in flight and a later send resumes. `upload-page-script.test.ts` gives its stand-in
   context the browser globals the sender now uses. Done when: green, branch coverage of the file ≥ 95%.
2. **Docs and version.** README §4.3, CHANGELOG, files 0.8.0.

## Done when
- Typecheck, lint, language gate, the files suite and the repository tests green; CI green on the pull request.

## Progress
- [x] 1 Sender (client.test.ts 18 green, upload-page-script.test.ts green; send-upload.ts branch coverage 96.97%, the
  two uncovered branches are the default `fetch` and a missing `upload-received` header, both as before)
- [x] 2 Docs and version (README §4.3, CHANGELOG 0.8.0, version 0.8.0)

## Decisions (auto)
- Lanes over the missing list rather than a fixed window: simplest, and every chunk is sent once.
- The first failure stops every lane: the app's resume sends what is missing, and a half-dead link is not hammered.
- `408` joins the passing failures: a proxy answers it for a request it timed out, never for a bad request here.
- The upload page keeps the defaults (one at a time, no retry); its users are assistants on good links.
