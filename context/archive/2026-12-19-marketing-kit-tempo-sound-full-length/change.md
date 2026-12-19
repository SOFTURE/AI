---
change_id: marketing-kit-tempo-sound-full-length
title: "marketing-kit: a stretched clip's sound ends with its picture"
status: archived
roadmap_item: null
branch: claude/marketing-kit-tempo-sound-full-length
created: 2026-12-19
updated: 2026-12-19
archived_at: 2026-12-19
---

## Intent
An adopting app's integration test of per-clip tempos found a clip of 6 s at 1.2 whose normalized sound was 4.949 s
against a 5.000 s picture: `rubberband` drops its last buffered samples on an AAC source (phone clips), up to ~50 ms.
The stretched sound must last exactly as long as the stretched picture.

## Context
- `buildNormalizeArgs` stretches the sound with `-af rubberband=…` and cuts the output with `-t` (the played length).
- Measured with ffmpeg 7.1: AAC sources at 6 s/1.2, 4 s/1.2 and 6 s/1.25 come out 51 to 55 ms short; WAV sources are
  exact; `atempo` overshoots slightly, which `-t` already cuts.

## Scope
- `apad` after the tempo filter in the normalize step (bounded by the existing `-t`); a test with an AAC source;
  CHANGELOG 0.71.1, version bump.
- Out of scope: `stretchAudio` (its inputs in the pipeline are WAV, measured exact).

## Decisions (auto)
- Pad rather than compensate the tempo: the tail is near-silent filler, and `-t` makes the length exact whichever
  stretch ran.
- No `NORMALIZE_VERSION` bump: only clips with a tempo change, and 0.70.0's tempo has not reached a production cache.

## Notes
- research and frame skipped: one filter in one function, the cause measured above.
