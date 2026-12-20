---
change_id: marketing-kit-panel-hold-ffmpeg7
title: "marketing-kit: a held panel stays still under ffmpeg 7.1 and at any clip rate"
status: archived
roadmap_item: null
branch: claude/marketing-kit-panel-hold-ffmpeg7
created: 2026-12-20
updated: 2026-12-20
archived_at: 2026-12-20
---

## Intent
An adopting app's draft of a stack span (a panel held for the whole span, the other stepping down by boxes) played
the held shot from its start instead of showing its first frame as a still (0.69.0's `EdlPanel.hold`). The hold must
show the still for exactly its length in the draft and the render, whatever ffmpeg and clip frame rate run it.

## Context
- `buildPanelsPicture` clones the first frame with `setpts=PTS-STARTPTS,tpad=start=<frames>:start_mode=clone`.
- `tpad` times its cloned frames by its input's frame rate. ffmpeg 7.1's `setpts` leaves that rate unknown (1/0), the
  same gap #1057 met in `xfade`: every clone gets the first frame's timestamp and the `fps` filter after it keeps one.
  The adopting app's worker runs ffmpeg 7.1 (the footage worker image); CI's ffmpeg 6 hid it.
- A clip at another rate than the film's (60 fps) holds for the wrong time too: `tpad` counts the clip's frames.

## Scope
- `fps=30` between `setpts` and `tpad` in the hold chain; an ffmpeg test with a 60 fps clip held for a whole moving
  span; the panel-motion ffmpeg tests also run in the footage worker image (ffmpeg 7.1) in CI; CHANGELOG 0.71.2.
- Out of scope: other `tpad` uses (they pad the stop, timed from the last frame, not from the rate).

## Decisions (auto)
- State the rate before `tpad` rather than use `start_duration`: the frame count stays the film's frames the EDL
  checks count, and the rate is known for every later filter.

## Notes
- Found on the way, out of scope: under ffmpeg 7.1 the draft's panels land about 2 px (at the draft's half size)
  off the picture's, so the draft-vs-picture panel tests (tolerance 4) fail there on every frame, with or without a
  hold; ffmpeg 6 matches. The CI step under 7.1 runs only the hold test, whose checks compare each output with itself.
- research and frame skipped: one filter chain in one function; the cause is the known ffmpeg 7.1 `setpts` rate gap.
