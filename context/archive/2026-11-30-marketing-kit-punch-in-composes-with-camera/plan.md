# Plan: marketing-kit-punch-in-composes-with-camera

## Steps

1. `overlays.ts`: drop the refusals of a punch-in on a `kenburns` segment and on a segment with a `camera`; refuse one
   that starts inside a stutter's wide frames (`STUTTER_FRAMES`), naming when they end; cap its `scale` so the peak
   over the segment's own tightest zoom stays at `MAX_CAMERA_SCALE` (`getSegmentScaleRange`, exported from
   `compose.ts`: the lowest and highest scale the segment's own zoom takes).
2. `draft.ts`: a stutter multiplies its punch-ins too (`if(lt(on,5),1,scale)*(1+…)`).
3. `compose.ts`: a segment whose own zoom moves (a camera move, Ken Burns) and holds a punch-in gets its scale set at
   every film frame from its start to the later of the move's end and the last punch-in's end
   (`getComposedScaleSets`), in place of the move's and the punch-ins' tweens; every other punch-in keeps its two
   tweens from the segment's starting scale.
4. Tests: overlays (accepted on a framing, a still full frame, a push, Ken Burns and a stutter; refused in the wide
   frames; the cap), draft expression (stutter, push, framing), composition (unchanged markup without a punch-in on a
   zoom; per-frame sets with exact values; tweens on a framing), a real ffmpeg draft measuring the composed zoom on a
   marker clip, and Chromium seeking the composition and reading the picture's scale at the same frames.
5. README, CHANGELOG, 0.46.0, `tools/deploy` dev range and lockfile if they pin the kit.

## Progress

- [x] 1 Overlays check and cap (`resolveEdlOverlays`; `getSegmentTightestScale`).
- [x] 2 Draft stutter (`buildPictureFilters`: the stutter's expression times the punch-ins).
- [x] 3 Composition per frame (`getComposedScaleSets`, `isSegmentZoomMoving`, `getKenBurnsFactor`).
- [x] 4 Tests: `camera.test.ts` (accepted on a framing, a still full frame, a push, at the cap; stutter wide frames
  refused; draft expressions; per-frame sets and tweens; Ken Burns sets), `overlays.test.ts` (Ken Burns accepted),
  `tests/punch-in-composes-with-camera.test.ts` (real ffmpeg draft on a marker clip measured at 13 seconds within
  0.025; Chromium seeking the composition, the picture's scale within 0.001 at the same seconds, monotonic rise on the
  push-in). `npx vitest run tools/marketing-kit/src/footage`: 945 tests green before the test edits (2 expected
  refusal tests updated); with `PLAYWRIGHT_CHROMIUM_PATH` the new file 16/16 green. Typecheck and lint clean.
- [x] 5 README, CHANGELOG 0.46.0, `tools/deploy` dev range, lockfile, exports.

## Decisions (auto)

- Per-frame `tl.set`s over a moving zoom rather than a wrapper element: the markup of every film stays the same, and
  the capture renders frame by frame, so the sets are exact where it looks.
- Ken Burns composes too (a linear move), so nothing is refused for the segment's own zoom.
- The cap lowers the punch-in rather than refusing it: an app's planner may choose the framing after the edit, so a
  refusal would come late again.
