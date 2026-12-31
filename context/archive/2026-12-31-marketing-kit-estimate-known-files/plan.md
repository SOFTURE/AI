# Plan: marketing-kit-estimate-known-files

## Approach
`EstimateFootageOptions.knownFiles`: by clip id, `{ duration?, sha256? }` of the clip's local file. A clip with a
usable `duration` (finite, above 0) is not probed; a talking clip with a usable `sha256` (64 lowercase hex digits)
is not read. Each fact is taken alone, and an unusable one falls back to the probe or the hash. The file's existence
is still checked, and the trim checks run on the known length.

## Decisions (auto)
- D1 A narrow fact (`duration`), not a whole `FootageProbe`: the estimate reads nothing else, and a caller's stored
  probe may lack newer fields.
- D2 The key is built by a new exported `getClipCacheKeyFromHash(sha256, clip)`; `getClipCacheKey` calls it, so the
  two can never differ.
- D3 An unusable fact is ignored, not an error: the result is the same as without the option.
- D4 Patch release 0.84.3.

## Phases
1. Code and tests (TDD), `src/footage/paid.ts`, `probe.ts`, `index.ts`, `paid.test.ts`:
   - with real ffmpeg: the estimate with the file's true facts equals the estimate without them (deep equal), cached
     and uncached, with and without isolation;
   - no process and no read: with facts, a file that is not a video (text bytes) is estimated from them, where
     without them it fails at ffprobe; a wrong `sha256` misses the cache entry (proof the given hash is the key);
   - fallback: an unusable duration or hash gives the same result as no facts (real ffmpeg);
   - a missing file still fails with `no file at`; a trim past the known length still fails with the same sentence.
2. Docs: README (the estimate's section), CHANGELOG 0.84.3, version in `package.json` and the lockfile.

## Progress
- [x] Phase 1: code and tests
- [x] Phase 2: README, CHANGELOG, version
