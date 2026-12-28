---
change_id: marketing-kit-cover-grid-window
title: "marketing-kit: photo covers keep the photo and the text inside the profile grid's 3:4 window"
status: archived
roadmap_item: null
issue: null
branch: claude/cover-grid-window
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
A photo cover (`renderPhotoCover`) looks right where a profile shows it, in the grid of Instagram and TikTok: the
grid shows the centre 3:4 of the 1080×1920 cover (rows 240 to 1680), so the photo is placed to fill that window
(an upright 3:4 phone photo whole, the focus point kept inside it), and the text block of the low position starts
on one fixed row whatever the number of title lines, so the kickers and titles of a profile's covers line up.

## Context
- Reported by an adopting app's owner with screenshots of both grids (2026-12-28): the kickers and titles of covers
  with low text sit on different rows (a one-line title starts lower than a two-line one: the block is anchored by its
  foot), and the subject at the photo's lower edge (a boat at focus y 0.88) is cut on the grid although the cover
  shows it: an upright 3:4 photo is scaled to fill 9:16 (1440×1920, sides cut) and the grid then cuts 240 rows at
  the top and the bottom.
- Instagram's profile grid shows 3:4 tiles since January 2025, cut from the centre of a 9:16 cover; TikTok's profile
  grid shows 3:4 tiles too (the owner's screenshots: tiles 305×407 in both apps). Covers with text at the top already
  line up: that block is anchored by its head.

## Constraints
- One cover size (1080×1920) for every network; no per-network files.
- `fit: "frame"` keeps today's crop for an app that wants it; the default changes, so a minor release (0.84.0), and
  `@softure-ai/deploy` accepts `^0.84.0`.
- A block too tall to start on the fixed row (a long title on four or five lines) still fits: it moves up as before.

## Notes
- `frame` skipped: the observation, the cause and the fix are measured on the published covers and the screenshots.

## Roadmap handoff
- **Status:** done
- **Done:** marketing-kit 0.84.0: photo covers fill the profile grid's centre 3:4 (`fit: "grid"`, backdrop from the
  photo's edges) and low text starts on one row.
