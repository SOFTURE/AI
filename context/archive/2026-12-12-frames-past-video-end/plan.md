# Plan: frames-past-video-end

## Approach
In `extractFrames`, each frame goes through `writeFrame(time)`: run ffmpeg, then check the output exists. A failure
that is not an abort retries once at 0 s when no first-picture frame is in the sheet yet; otherwise the frame is left
out. A sheet with no frame at all, or a frame that fails at 0 s, answers `{ ok: false, error }` with ffmpeg's sentence.
An aborted signal rethrows.

## Phases
1. **Fallback and result, test-first.** `frames.test.ts`: with `process.js`/`probe.js` mocked, a throwing seek falls
   back to 0 s; two failing seeks keep one 0 s frame; a failure at 0 s and a missing output answer `ok: false`; an
   abort rejects. With real ffmpeg (`runIf`), a fixture of one picture and 0.2 s of sound gives frames, never a throw.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.63.1 released.

## Progress
- [x] 1 Fallback and result, test-first (4 of 7 new mocked tests and the real-ffmpeg test red before; marketing-kit 2165 passed; real ffmpeg 6.1 and 9.0.2 green)
