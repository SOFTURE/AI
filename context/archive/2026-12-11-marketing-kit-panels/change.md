---
change_id: marketing-kit-panels
title: "marketing-kit: several clips in one frame, as panels on a canvas"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-panels
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
An editor (often an agent) puts two or more shots on one screen in a reel: before and after, a view and the face
reacting to it, two places, a talking head over b-roll. A segment plays one to three clips at once, each in its own
rectangle (a panel) on a canvas, through named layouts so nobody counts pixels.

## Context
- An adopting app's owner asked for "two videos on one screen" after studying a reference reel; the building block
  must be generic (neutral defaults, every knob optional), not that reel's look.
- The kit's only multi-shot frame is the split screen (`footage/split-screen.ts`): three full-width bands, one filter
  builder for the draft and the render's picture. Panels generalise its crop-to-a-rectangle into free rectangles
  overlaid on a canvas.

## Constraints
- Without `panels` every EDL draws exactly as before; the split's op, layer and picture stay as they are.
- Draft and render draw the same picture.
- Each panel is a decoder on a shared server: at most three, and the cost measured.

## Decisions (auto)
- `EdlSegment.panels` beside `split` (one or the other): `{ layout, panels, canvas?, gap?, radius?, border?, corner? }`.
- Layouts `single` (16:9 centred), `stack` (two 16:9, centred as a group), `side_by_side`, `pip` (9:16 in a corner,
  default top right, clear of the header and the buttons) and `split` (the split screen's bands, `getSplitBoxes`,
  which the split now takes its band heights from). A panel's `box` in px of the film's frame replaces its slot.
- Canvas black by default (an app passes its brand colour) or a blurred, shrunk copy of one panel.
- Rounded corners by a one-frame `geq` mask looped and `alphamerge`d; a border as a rectangle behind the panel.
- Sound stays the segment's own (as the split); panels are silent pictures.
- Same stillness and neighbour rules as the split; overlays and captions are allowed over panels.
- Minor release 0.61.0.

## Notes
- research and frame skipped: the compositor path (split screen) was read directly (Context); one new segment field on
  an existing pipeline, the request names the generic solution.

## Done
`EdlSegment.panels` draws one to three clips at once on a canvas through `single`, `stack`, `side_by_side`, `pip` and
`split` layouts or own boxes, with a cover crop at a focus, a colour or blurred canvas, and optional gap, radius and
border; draft and render alike (`buildPanelsFilters`), locked by 24 tests in `footage/panels.test.ts` (every layout
drawn by ffmpeg in both paths and compared frame by frame). Measured: a 30 s 1080x1920 two-panel piece 14 s / 344 MB
peak against 10 s / 279 MB for one shot. Released as marketing-kit 0.61.0.
