---
change_id: marketing-kit-shrink-draft-memory
title: "marketing-kit: a shrink late in a long draft no longer holds every earlier frame in memory"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-bke992
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
A `shrink` window placed late in a long draft runs ffmpeg in flat memory, as one near the start does. An adopting
app's worker (1.5 GiB memory limit) was killed while drafting a reel with a shrink at 136.7 s; the same shrink at
6.7 s drafted fine.

## Context
marketing-kit 0.51.0 `buildShrinkFilters` splits the burned picture, trims the shrink's frames out of one branch with
`setpts=PTS-STARTPTS` and moves them back to `first/fps` before `overlay`. The overlay cannot take a frame of the main
branch before its second input has a frame, and that input's first frame is the shrink's first: every earlier frame
of the main branch (0.78 MB each at 540x960) is queued until then.

## Scope
- The window's stream is led by `first` fully transparent frames (`tpad`), so the overlay pairs every frame at once.
- A regression test runs the filters in ffmpeg with a window at 60 s over distinct frames and bounds `maxrss`.
- Patch release; no API change. The render (Chromium stages) has no ffmpeg graph for a shrink; the drawn-transition
  join's split and trims were measured flat (65 MB with the cut at 60 s).

## Decisions (auto)
- `tpad` with `color=black@0` on a `yuva420p` stream, rather than an overlay `enable` window over a full-length
  branch: the canvas, blur and zoom stay on the shrink's frames only, so the cost does not grow with the reel.

## Notes
- research and frame skipped: the cause is measured (ffmpeg `-benchmark` maxrss 1.6 GB before, 84 MB after, window
  at 60 s, 540x960 testsrc2) and the fix is local to one filter chain.

## Done
A shrink's draft filters lead the window with clear frames, so ffmpeg memory stays flat wherever the shrink sits
(regression test with `maxrss` under 400 MB; 1.6 GB before). Released as marketing-kit 0.51.1.
