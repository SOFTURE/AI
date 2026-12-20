---
change_id: marketing-kit-draft-colour-ffmpeg7
title: "marketing-kit: the draft carries the picture's BT.709 colours under ffmpeg 7.1"
status: archived
roadmap_item: null
branch: claude/marketing-kit-draft-colour-ffmpeg7
created: 2026-12-20
updated: 2026-12-20
archived_at: 2026-12-20
---

## Intent
Under ffmpeg 7.1 (the footage worker image an adopting app runs) the draft-vs-picture panel tests failed on every
frame (mean difference 6 to 14 against a tolerance of 4), recorded by marketing-kit-panel-hold-ffmpeg7 as "the
draft's panels land about 2 px off". The draft must show the same picture as the render under ffmpeg 6 and 7.1.

## Context
- Measured under ffmpeg 7.1.1 (Ubuntu 25.10 container): the best shift between a draft frame and the picture's frame
  is 0 px in x and y, and no time offset matches better. The difference is the luma of every colour bar: the
  picture's output is tagged BT.709 (`-colorspace bt709`, `picture.ts`), and ffmpeg 7's filter graph negotiates that
  colour space, so it converts a source with no colour tags (read as BT.601) into the BT.709 matrix. The draft's
  output carries no tags, so its graph keeps the BT.601 values. ffmpeg 6 only wrote the tags and converted nothing.
- The same fixture clips tagged BT.709 make every draft-vs-picture test pass under ffmpeg 7.1: geometry matches.
- Real clips are normalized to BT.709 (`normalize.ts`), but the draft also draws RGB sources (cards, overlays, colour
  canvases, the preset's pill colours), which under ffmpeg 7.1 the draft converts with the BT.601 matrix into an
  untagged file and the render with BT.709: their colours differ slightly between the two.

## Scope
- The draft's encodes (one run, a piece, the join) state BT.709 primaries, transfer and matrix as the picture does.
- A test of those arguments; the panel-motion ffmpeg tests (draft vs picture) run in the footage worker image
  (ffmpeg 7.1) in CI; CHANGELOG 0.71.3.

## Decisions (auto)
- Tag the draft as the picture is tagged, rather than leave both untagged: the render's BT.709 tags are the film's
  contract (normalized clips, the final film), and the draft follows the render.

## Notes
- research and frame skipped: one output argument list in one file; the cause is measured above.
