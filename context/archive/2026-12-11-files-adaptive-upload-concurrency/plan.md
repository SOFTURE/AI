# Plan: files-adaptive-upload-concurrency

## Approach
Additive increase, multiplicative decrease over the lanes of `sendUpload`. Each attempt notes the round (the count of
cuts acted on) it started in; a cut halves the limit only when its round is the current one, so one congestion that
cuts six requests halves once. Every `limit` chunks delivered in a row raise it by one, up to `concurrency`. Lanes are
started on demand (`fillLanes`) after each delivered chunk; a lane stops taking chunks while more lanes run than the
limit, and a cut lane over the limit gives way: it leaves the lane count at once (so two lanes cut together never both
leave) and puts its chunk back at the front of the queue without spending a retry. The last lane never gives way, so no
chunk is left behind. `startSlowLink` gains `linkBytesPerSecond`, a rate every body in flight shares.

## Phases
1. **Adaptive lanes and tests (test-first for the stall).** `client.test.ts` with a link that answers 502 to a PUT that
   shared it with more than N others: (a) fixed eight answers `files.network`, adaptive delivers the file and halves
   once per round (8 -> 4 -> 2); (b) on a one-request link with two retries only giving way lets the file through;
   (c) the limit rises 1 -> 2 -> 3 -> 4 on a wide link; (d) `startConcurrency` below one, above `concurrency`, not a
   number, and ignored without `adaptConcurrency`; (e) concurrency 1 never reports a change; (f) the last lane stops at
   its exhausted retries. `slow-link.test.ts` over a real socket at 256 KiB/s shared with a 400 ms read timeout:
   (g) fixed six never gets a chunk through, adaptive delivers it and the SHA-256 matches.
2. **Docs and version.** README, CHANGELOG, 0.11.0.

## Done when
- The new tests pass (the socket test five times in a row); the files package suite, typecheck, ESLint and the
  language gate green; send-upload.ts keeps full line coverage.

## Progress
- [x] 1 Adaptive lanes and tests (files suite 307 green; socket test 5/5; send-upload.ts 100 % lines)
- [x] 2 Docs and version (README, CHANGELOG, 0.11.0)

## Decisions (auto)
- Opt-in (`adaptConcurrency`) rather than a new default: a desktop upload on a wide link keeps its behaviour.
- A cut lane over the limit gives its chunk back instead of retrying: congestion is not that chunk's fault, and
  spending its retries would stop the whole send.
- Raise by one per `limit` delivered chunks (one round), the usual additive increase.
