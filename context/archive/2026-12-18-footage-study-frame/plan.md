# Plan: footage-study-frame

## Approach
`runPrepareFootage` takes `options.frame ?? getFrame(film)`; `getStudyFrame` scales the format's frame to a width with
even sides; an invalid frame is an input error before any work.

## Phases
1. **Option, test-first.** `pipeline.test.ts`: study and full copies side by side in the cache, a hit for a later film,
   refused frames, `getStudyFrame` rounding and bounds.
2. **Release.** README, CHANGELOG 0.67.0, version bump, deploy dev range.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.67.0 released.

## Progress
- [x] 1 Option, test-first (36 tests in `pipeline.test.ts`, ffmpeg 6.1)
- [x] 2 Release (CHANGELOG 0.67.0, version bump; published by auto-release after the merge)
