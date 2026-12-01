---
change_id: marketing-kit-shrink-lead-ffmpeg7
title: "marketing-kit: a shrink's clear lead keeps the draft's memory flat under ffmpeg 7 too"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-bke992
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
A `shrink` window late in a long draft runs in flat memory under ffmpeg 7.1 (Debian 13, the footage worker image), as
0.51.1 made it under ffmpeg 6. An adopting app's worker on 0.51.1 was still killed (1.5 GiB limit) drafting a reel with
a shrink at 135.8 s.

## Context
0.51.1 led the window's stream with `tpad=start=<first>:color=black@0`. Measured on the app's worker image
(ffmpeg 7.1.5): the same graph over 143.58 s of testsrc2 was OOM-killed under a 1536 MB limit, while ffmpeg 6.1 ran it
in 114 MB. Under ffmpeg 7 `tpad` draws its lead only after the window's first frame arrives, so the overlay again holds
every earlier frame. The package test ran only under the static ffmpeg 6 of CI, so it passed.

## Scope
- The lead comes from a `color` source of its own (`trim=end_frame=<first>`), joined to the window with `concat`.
- The memory test reads ffmpeg 7's `KiB` maxrss too and runs in CI inside the footage worker image (ffmpeg 7.1).
- Patch release; no API change.

## Decisions (auto)
- `color` + `concat` rather than `tpad`: measured flat on ffmpeg 7.1 (96 MB on 110 s, 125 MB on the app's 143.58 s
  graph) and on ffmpeg 6.1; the window's frames and timestamps are unchanged.
- `setsar=1` on both concat inputs, which concat requires to match.

## Notes
- research and frame skipped: the cause is measured on the failing ffmpeg version and the fix is local to one chain.

## Done
A shrink's draft lead is drawn by its own source, so the draft's memory stays flat under ffmpeg 6 and 7 (app graph on
ffmpeg 7.1: OOM-killed before, 125 MB after). CI checks it in the ffmpeg 7.1 image. Released as marketing-kit 0.51.2.
