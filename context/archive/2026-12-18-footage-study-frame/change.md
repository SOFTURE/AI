---
change_id: footage-study-frame
title: "marketing-kit: normalize clips to a smaller study frame"
status: archived
roadmap_item: null
branch: claude/project-thread-9h4rhf
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
An adopting app studies every clip it is given (contact sheets, motion, transcripts) before the cut is known, so today
it normalizes every clip at the film's full frame: 30 phone clips took 2.6 GB and filled a shared server's disk. The
kit lets `prepareFootage` normalize to a smaller frame of the same shape (`frame`, `getStudyFrame`), so the app studies
light copies and normalizes at full size only the clips its cut uses, at the draft and the render.

## Context
- `prepareFootage` takes the frame from the film's format (`getFrame`); the stamp and the shared cache key already
  carry the frame, so another frame needs no new cache rule.
- Contact sheets are 360 px wide and the motion measure compares 64 px frames, so 540 px copies lose nothing they read;
  the sound is normalized the same at every frame (48 kHz stereo), so transcripts and their cache are unchanged.

## Scope
- `prepareFootage`'s `frame` option (`PrepareFootageOptions`), `getStudyFrame`, `STUDY_FRAME_WIDTH`, an input error for
  a frame ffmpeg cannot encode; tests; README, CHANGELOG, 0.67.0; `tools/deploy` dev range.
- Out of scope: the app's use of it (the adopting app's own change).

## Decisions (auto)
- A plain `frame` option rather than a "study" mode: the caller picks the frame, `getStudyFrame` gives the usual one.
- 540 px wide by default: half the vertical frame, above the 360 px contact sheets.
- Odd, zero or fractional sides are refused up front (`kind: "input"`) instead of failing inside ffmpeg.

## Notes
- research and frame skipped: a one-option change; the stamp and cache key already include the frame (read in
  `pipeline.ts`).

## Done
`prepareFootage` takes `frame`; `getStudyFrame` and `STUDY_FRAME_WIDTH` exported; 0.67.0. Tests: a study copy at
540x960 and a full copy of one clip under two keys side by side, a later film served the study copy from the cache,
refused frames, `getStudyFrame`'s rounding and bounds.
