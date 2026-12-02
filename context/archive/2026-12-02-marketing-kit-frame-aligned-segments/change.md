---
change_id: marketing-kit-frame-aligned-segments
title: "marketing-kit: every segment starts on the same film frame in the picture, the composition and the draft"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-mh6pt1
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
A cut whose segment boundaries fall between film frames (EDL seconds in milliseconds, 30 fps) renders and drafts
exactly like a frame-aligned one: the render's zoom changes on the frame the picture changes segment, and the draft
places every segment on the same film frames as the render.

## Context
Measured on an adopting app's 146 s reel (35 segments, 9 drawn transitions, camera moves, ffmpeg 7.1.5):
- **Render.** `planFootagePicture` starts each piece on `round(start x 30)`, while `composeFootage` sets
  `#picture`'s scale (and starts every camera, ease, Ken Burns and stutter tween) at the exact second. At 6.5033 s
  the picture switches on frame 195 but the scale on frame 196, so the first frame of a segment shows the previous
  segment's zoom. On a drawn transition whose outgoing tail is baked relative to the incoming zoom, that frame is
  zoomed twice: a visible jump on the first frame of `card`, `slide` and `push` (SSIM scene score 0.25-0.30 on that
  frame, none in the draft).
- **Draft.** Each segment's stream is `trim=duration=<seconds>`, i.e. `ceil(length x 30)` frames, not the film frames
  between its start and the next one. Concats add the surplus, drawn joins cut back to absolute frames, xfade offsets
  are unrounded: the draft drifts from the render by up to a few frames and a `pieces` draft loses frames (a 6.06 s
  test cut of six 1.01 s segments: 180-181 frames instead of 182, segments shifted).

## Scope
- One helper gives a segment's first film frame and its frames (`round(start x 30)`), used by the picture, the
  composition's segment timeline and the draft.
- `composeFootage` with a picture: every segment-start set and tween starts at the segment's first frame (as a time
  no later than that frame and after the one before).
- The draft: every segment stream is exactly its film frames plus the incoming overlap; xfade offsets and durations
  in whole frames.
- Tests: unit tests on the timeline times and filters; ffmpeg tests with non-frame-aligned segments that check the
  frame count and the film frame each segment starts on for `single` and `pieces` drafts, every drawn transition and a
  fade; the existing draft-vs-picture tests extended to non-aligned cuts.
- Patch release; no API change.

## Decisions (auto)
- Frame-align the composition only when it plays the cut's picture: the per-segment video path keeps its seconds
  (its videos start at `data-start` seconds).
- A frame's time in the composition is `floor(frame x 1000 / 30) / 1000`: never after the frame, always after the one
  before (33 ms apart), so GSAP applies the set on exactly that frame.

## Notes
- frame skipped: the cause is measured on the production render and draft and reproduced locally.

## Done
A cut between two film frames lands every segment on the same frame in the render's picture, its composition and the
draft: the zoom changes with the picture (no double zoom on a drawn transition's first frame) and the draft keeps the
render's frames in one run and in pieces (a pieces draft no longer loses frames). Locked by `segment-frames.test.ts`
(every drawn transition, a fade and a cut, under ffmpeg 6 and in CI under the worker image's ffmpeg 7.1). Released
as marketing-kit 0.51.3.
