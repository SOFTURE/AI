# Research: marketing-kit-frame-aligned-segments

## How it works today
- `src/footage/edl.ts` `getSegmentStarts`: cumulative segment lengths in seconds (r3), not rounded to frames.
- `src/footage/picture.ts` `planFootagePicture`: piece `frame = round(start x 30)`, `frames` = next piece's frame minus
  this one; the outgoing tail of a fade or drawn transition is baked at `max(1, reached / scales[index])` for a camera
  (the composition holds the incoming zoom during the blend).
- `src/footage/compose.ts` `composeFootage`, segment loop: `tl.set("#picture", { scale })` at `starts[index]`, the
  stutter's second set at `start + 5/30`, camera, ease and Ken Burns `fromTo` at `start`, `getComposedScaleSets` from
  `start`. Hyperframes samples the timeline at `n / 30`, so a set at 6.5033 s first shows on frame 196.
- `src/footage/draft.ts` `buildDraftPictureGraph`: each segment `-t seconds`, then `tpad`, `trim=duration=seconds`
  (`ceil(seconds x 30)` frames); cuts by `concat`, fades by `xfade` at second offsets, drawn transitions by
  `buildDrawnJoin` at `at = round(start x 30) - round(base x 30)`; `planFootageDraftPieces` cuts pieces by
  `round(start x 30)` frames.

## Measurements
- Production render vs draft of the adopting app's reel (side-by-side frames and SSIM, ffmpeg 7.1.5): hard cuts of
  the render land on `round(start x 30)`; frame 0 of `card` (27.68 s), `slide` (120.88 s), `push` (132.68 s) jumps
  (scene 0.25-0.30); the draft trails the render by about a frame per drawn transition.
- Local repro (ffmpeg 6.1.1), six 1.01 s segments, transitions every second cut: `single` 182 frames, `pieces`
  (1 or 2 segments per piece) 180-181, a whip piece of two segments 30 frames instead of 31.

## Tests that cover it
- `drawn-transitions.test.ts` compares draft and picture frames for each drawn transition on 2 s + 2 s shots
  (frame-aligned, so it misses this); `picture.test.ts`, `compose.test.ts`, `draft.test.ts`,
  `tests/draft-assembly.test.ts`, `tests/draft-matches-render.test.ts` (Chromium).
- CI job `footage-image` runs chosen package tests in the footage worker image (ffmpeg 7.1).

## Risks
- Existing tests assert exact filter strings (`trim=duration=`, xfade offsets, `tl.set` times): they change with
  the fix and are updated to the new contract.
- Frame-aligned starts move a set by at most half a frame; captions, sounds and overlays keep their own times.
