---
change_id: panel-hold-and-grow
title: "marketing-kit: a panel held on a still, and the panel left growing into the full frame"
status: archived
roadmap_item: null
branch: claude/marketing-kit-panel-hold-grow
created: 2026-12-19
updated: 2026-12-19
archived_at: 2026-12-19
---

## Intent
An adopting app cuts a stacked two-panel reveal: people leave the bottom panel while the top one should stay a still
(no people in it) until they are gone, then the top panel opens into the whole frame and the cut goes on full-screen.
Panels had neither: every panel plays from the span's start, and an exit's `full` settle cuts to the full frame at
once. Two generic knobs: a panel's `hold` and an exit's `others: "grow"`.

## Context
- `getPanelsMotion` works out each panel's window and picture per frame; the picture is cover-cropped once at a fixed
  size, so nothing can zoom in that model. A grow needs the shot scaled per frame.
- Normalized clips are the film's frame, so a panel's picture is the frame-sized shot scaled by
  `max(size / frame)` with the crop's offset; the full frame is the shot at scale 1. Interpolating scale, offset and
  window between the two lands exactly on both ends.
- ffmpeg 6.1 and 7.1: `scale` with `eval=frame` changes the frame size per frame, and `overlay` takes it.

## Scope
- `EdlPanel.hold`, `getHoldFrames`, the hold in `buildPanelsPicture` (a cloned first frame, `tpad`), the footage
  check in `validateEdl`; `PANEL_SETTLES` `grow`, `PanelPose.cover` / `PanelCover`, the grow layer in the moving
  builder, the grow's checks; `findOverlayPanelBox` sees a grow as a move; README, CHANGELOG, 0.69.0, schema, deploy
  dev range.
- Out of scope: the adopting app's wiring (its own change).

## Decisions (auto)
- The still is the panel's first frame (its `start`), and the shot plays from `start` after it: one knob, and the
  editor picks the frame by `start`.
- The grow is drawn over the panels (the leaving one slides under it) and its last frame hands over to the existing
  full-frame settle, so a grow ends where `full` ends.
- A grow on a `cut` exit still takes its frames (like `center`).

## Notes
- research skipped: two files of one module, read whole (`panels.ts`, `panel-motion.ts`), plus the callers
  (`draft.ts`, `picture.ts`, `edl.ts`, `overlays.ts`).

## Done
`EdlPanel.hold` and `others: "grow"` in 0.69.0; `getHoldFrames`, `PanelCover` exported. Tests: schema, hold frames,
the grow's covers frame by frame (a full-width panel at scale 1, a pip panel scaled with its focus), the grow's
checks, the filters, a held panel's footage need and a hold past the segment, an overlay refused on a growing panel;
with ffmpeg, a grow from a pip and a held stack panel's grow drawn alike in the draft and the render's picture on every
frame and landing on the full frame without a jump, and a held still for exactly its frames.
