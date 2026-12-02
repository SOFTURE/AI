# Plan: marketing-kit-frame-aligned-segments

## Approach
One source of truth for where a segment sits in film frames: `getSegmentFrames(edl)` in `edl.ts` returns each
segment's `{ frame, frames }` (`round(start x 30)`, up to the next one's frame or the cut's last frame, at least 1).
The picture, the composition (with a picture) and the draft all read it.

## Key decisions
- `planFootagePicture` keeps its output exactly (it already uses these frames); it now calls the helper.
- `composeFootage` with `assets.picture`: segment `start` becomes `getFrameTime(frame)` =
  `floor(frame x 1000 / 30) / 1000`; the stutter's set at `getFrameTime(frame + 5)`; `getComposedScaleSets` gets the
  aligned start. Without a picture nothing changes.
- The draft: `DraftSegmentPlan` gains `frame`, `frames` and `streamFrames` (frames plus the next segment's overlap in
  frames). The fit chain trims by `end_frame=streamFrames` after a clone pad that always covers it; the input reads
  `streamFrames / 30` plus one frame. `xfade` offsets are `(frame - base frame) / 30` and durations
  `overlap frames / 30`, written with six decimals. Zoom expressions run over `frames`.

## Phases
### Phase 1: frame-aligned segments everywhere (TDD)
- Tests first:
  - `edl.test.ts`: `getSegmentFrames` on aligned and non-aligned cuts (sum equals the cut's frames, minimum 1).
  - `compose.test.ts`: with a picture and segments at 1.01 s, every segment set and tween starts at
    `getFrameTime(round(start x 30))`; the stutter's second set 5 frames later; without a picture the old seconds.
  - `draft.test.ts`: each segment's fit trims to its stream frames; xfade offsets in whole frames.
  - `drawn-transitions.test.ts` (ffmpeg): six 1.01 s segments with each drawn transition, a fade and a cut: `single`
    and `pieces` (1, 2 and 4 segments per piece) drafts have exactly the cut's frames and each segment's own colour
    starts on its `round(start x 30)` frame (after its transition's frames), the same frames as the picture's pieces.
- Code: `edl.ts` (`getSegmentFrames`, `getFrameTime`), `picture.ts`, `compose.ts`, `draft.ts`; CHANGELOG 0.51.3;
  version bump in `package.json` (and the lockfile entry).
- CI: the footage-image job also runs the new ffmpeg draft-alignment test under ffmpeg 7.1.
- Done when: the new tests fail on master and pass after; typecheck, lint, `npm test` for marketing-kit and its
  dependents; the ffmpeg test passes locally (6.1) and on the app's worker image (7.1.5).

## Progress
- [x] Phase 1: frame-aligned segments everywhere (`npx vitest run tools/marketing-kit/src/footage/segment-frames.test.ts`: 20 passed; on the master sources 17 of them fail; marketing-kit suite 2877 passed; typecheck and ESLint clean; local ffmpeg 6.1.1 repro: single and pieces drafts 182 of 182 frames, segments on frames 0/30/61/91/121/152; ffmpeg 7.1.5 on the app's worker image: single draft 182 frames, same colours frame for frame)
- [x] Fix from CI (ffmpeg 7.1 image): a `pieces` draft drew 178 of 182 frames. Bisected on the app's worker (ffmpeg 7.1.5): the piece graph yields 31 frames but the encode keeps 30 and the stream's length is a frame short, so the join overlaps; `-r 30` on the piece's output keeps every frame (pieces 30/31/30/30/31/30, join 182). Draft piece args state `-r 30`.
