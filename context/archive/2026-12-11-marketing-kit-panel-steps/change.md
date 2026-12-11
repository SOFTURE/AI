---
change_id: marketing-kit-panel-steps
title: "marketing-kit: panels change their layout in short timed steps, and a panel can leave"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-panel-steps
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
A panels span (0.61.0) holds still. An editor wants it to move with the music: in short timed steps the panels go to
another layout or to given rectangles, each panel either moving (picture and window together) or revealed (the
picture pinned, its window growing from an edge); and one panel can leave while the others stay or settle.

## Context
- An adopting app asked for the building block after studying a reference reel; it must be generic (neutral defaults,
  every knob optional, off unless set), not that reel's look.
- `footage/panels.ts` draws panels for the draft and the render's picture with one builder; both run at 30 fps and
  start each panel at the segment's first frame.

## Constraints
- Without `steps` or `exit` every EDL draws exactly as before (same filter strings).
- Draft and render draw the same frames, proven on every frame of a step.
- Short, plain motion: never past the target, no bounce, no blur.

## Decisions (auto)
- `panels.steps` (at most 12): `at` seconds in the segment, `frames` 3 to 12 (default 5), `easing` `linear_out`
  (default) or `ease_in_out`, to a `layout` or to `boxes` (a rectangle or `null` per panel), `follow` per panel
  (`move`, or `reveal` with an `edge`, default `top`). `panels.motion` holds the span's default `frames` and `easing`.
- `panels.exit`: one panel leaves on a `cut`, a `slide` to an `edge` (default `left`) or a `shrink` to its centre; the
  others `stay` (default), settle to the `center` in the same frames, or cut to `full` frame when the exit ends.
- A window is an alpha mask moved by `overlay` (`crop` sizes are fixed); each panel has one picture size for the span
  (its largest rectangle, or its own `size`), so nothing zooms during a step; positions are whole even px computed
  once; expressions read the segment's frame as `t` times the rate (`n` counts from 1 in ffmpeg 6.1).
- `radius` and `border` are refused with steps or an exit for now.
- Minor release 0.62.0.

## Notes
- research and frame skipped here: the adopting app's change (`panel-layout-steps`) carries the research, including
  an ffmpeg probe of the moving mask; this change implements its plan.

## Done
`EdlPanels.steps` and `EdlPanels.exit` move a panels span: timed steps to a layout or to rectangles (move or reveal,
`linear_out` or `ease_in_out`, never past the target), hidden panels revealed from an edge, one panel leaving by a
cut, slide or shrink while the others stay, centre or cut to full frame. One builder draws it for the draft and the
render's picture (`buildPanelsPicture`), locked by 29 tests in `footage/panel-motion.test.ts` (three fixtures drawn by
ffmpeg in both paths, every frame of every step compared). Measured: a 30 s 1080x1920 piece with six steps and an
exit 17 s / 400 MB peak against 9 s / 350 MB still. Released as marketing-kit 0.62.0.
