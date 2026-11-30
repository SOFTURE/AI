---
change_id: marketing-kit-punch-in-composes-with-camera
title: "marketing-kit: a punch-in composes with the segment's camera, Ken Burns zoom and stutter"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-punch-in-composes-with-camera
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent

An adopting app's owner put a `punch_in` on a word in a segment that starts on a `stutter`; the app's motion planner
gave that segment its tight framing (a `camera`), and the kit refused the overlay when the draft was drawn, minutes
after the edit was accepted (`segment "seg_30" has a camera (a move or a framing), which owns the picture's scale`).
A still full-frame camera (`from` = `to` = 1) is refused the same way. A punch-in should not be refused for the
segment's own zoom: its scale multiplies the camera's (a framing or a move), the Ken Burns zoom's or the stutter's
tight framing, drawn alike by the draft and the render.

## Context

- `overlays.ts` (`resolveEdlOverlays`) refuses a punch-in on a `kenburns` segment and on any segment with a `camera`.
- The draft (`draft.ts`, `buildPictureFilters`) already multiplies the segment's own zoom (an eased cut, a camera, Ken
  Burns) by each punch-in's rise, hold and fall, except on a stutter, whose path draws no punch-in.
- The render (`compose.ts`) tweens a punch-in from the segment's starting scale to `scale` times it and back; a camera
  move or a Ken Burns zoom tweens the same element's `scale`, so the two tweens would fight.

## Constraints

- An EDL whose punch-ins sit on segments without a zoom of their own draws exactly as before (same filters, same
  markup and tweens).
- The composed peak never passes the camera's cap (`MAX_CAMERA_SCALE`, 1.6): past it a 1080x1920 source shows its
  pixels.
- No paid call; fixtures only; real ffmpeg frames and Chromium where available, as the existing tests do.
- Minor bump (a refusal lifted, a new refusal and a new export): 0.46.0, or the next minor when another kit change
  lands first.

## Notes

- Archived 2026-11-30 with its pull request: all plan steps done, implementation review approved.
- Research is short (`research.md`); frame skipped: the adopting app's roadmap item (RMA-2) states the outcome.
