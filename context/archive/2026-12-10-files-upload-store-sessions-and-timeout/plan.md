# Plan: files-upload-store-sessions-and-timeout

## Approach
Each attempt of a request gets its own abort controller, aborted when the send stops or when `requestTimeoutMs` passes.
The attempt races the fetch against that abort, so it settles even when the fetch ignores its signal (the suspended
page's request). A given-up attempt is a network cut: retried after `retryDelaysMs`, then `files.network`. The timer is
cleared as soon as the attempt settles. `startSlowLink` gains `stallPuts`: PUTs read whole and never answered, the
connection held until the sender drops it.

The upload store keeps sessions in a second object store (version 2); `setSession` counts the file's record and puts
only `{ id, session }`; `list` takes the session from there and falls back to the one inside a version-1 record; `save`,
`remove` and `clear` cover both stores.

## Phases
1. **Timeout and tests (test-first for the hang).** `send-upload.ts` option and race; `slow-link.ts` `stallPuts` and
   `stats.stalled`. `client.test.ts`: (a) two PUTs deaf to their signal are given up and the file completes; (b) every
   attempt unanswered answers `files.network` after the retries; (c) the caller's abort ends a deaf request at once;
   (d) without, with 0 and with a long timeout a slow answer is waited for and an answered request is never aborted.
   `slow-link.test.ts`: (e) without a timeout the send still waits after three read timeouts (the bug); (f) with one,
   two stalled PUTs go again and the stored file's SHA-256 matches.
2. **Store (test-first).** `client-upload-store.test.ts`: (g) `setSession` touches only the sessions store (no get or
   put of the file's record) and a listed file reads whole afterwards; (h) a file saved again starts without the old
   session; (i) remove and clear drop the session; (j) a version-1 database upgrades with its uploads and sessions.
   Browser test: list, store a new session, then read the restored file.
3. **Docs and version.** README (option, `/testing` example), CHANGELOG, 0.10.0.

## Done when
- The new tests pass; the files package suite, typecheck, ESLint and the language gate green.

## Progress
- [x] 1 Timeout and tests (client.test.ts + slow-link.test.ts 31 green)
- [x] 2 Store (client-upload-store 23 green, browser tests 5 green in Chromium)
- [x] 3 Docs and version (README, CHANGELOG, 0.10.0)

## Decisions (auto)
- Sessions in their own object store rather than keeping the blob out of the record some other way: the fix must hold
  for lists already stored on phones, so version 1 records are read as they are.
- No WebKit in the container: the Safari behaviour is read from the production edge log (only re-sessioned restored
  files fail, with client cancels before the origin) and WebKit's IndexedDB blob-file handling (bug 228683); the test
  locks the property that prevents it (no write of the file's record).
- Race the fetch against the abort rather than trust the abort to reject it: the failing request is one the browser
  left hanging, so its signal may be ignored as well.
- No default timeout: a desktop upload of a large chunk on a slow line may honestly take long; the app knows its proxy.
