# Plan: marketing-kit-estimate-local-clips

## Approach
One phase, tests first.

## Phases
### Phase 1: the estimate reads only local clip files
- Tests first (`paid.test.ts`): a URL clip on a local HTTP server with no checked copy fails `estimateFootageFilm`
  and `estimateSpeechRanges` with `clip "talk": not downloaded yet ...` and the server gets no request; with ffmpeg,
  the same URL clip with its checked copy in `<buildDir>/sources` is priced from the copy and the server gets no
  request either.
- Code: `estimateFootageFilm` refuses a URL clip with no local copy before probing; TSDoc, README, CHANGELOG 0.77.3,
  version and lockfile entry.
- Done when: paid, isolate-ranges and pipeline tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the estimate reads only local clip files (453e4f5; paid tests incl. the new URL cases, typecheck and lint green locally; isolate-ranges times out one ffmpeg-heavy test in this container on master as well, green in CI)
