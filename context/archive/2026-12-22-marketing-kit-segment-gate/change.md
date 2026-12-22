---
change_id: marketing-kit-segment-gate
title: "marketing-kit: a gate in a segment's level (hits kept, the room between them lowered)"
status: archived
roadmap_item: null
branch: claude/marketing-kit-segment-gate
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
An adopting app's sound reel opens on a clip of a crowd jumping, played on its own sound. The owner wants only the
jumps heard: the room's noise between them lowered, not cut to silence, with smooth transitions. A segment's level
can set a gain, a limiter and a match, but nothing that tells the hits from the noise between them.

## Context
- `EdlSegment.level` (0.75.0) is applied in `buildSpeechArgs` after the segment's layers are mixed and before its
  fades; `resolveSegmentLevels` measures what needs measuring before the speech track is cut.
- ffmpeg's `agate` is a downward expander with a range (the most it lowers), attack, release and peak detection: one
  filter in the level's chain.

## Scope
- `EdlLevel.gate { reductionDb, thresholdDb? }` (schema, `diffEdl`), applied first in the level's filter.
- `resolveSegmentLevels` resolves a missing threshold from the segment's 20 ms window peaks, leaves the gate off when
  no hit stands out, measures the floor after the gate, and measures a match through the gate; reports `gates`.
- Draft and render log the gate. CHANGELOG 0.76.0, version, deploy's peer range, schema regenerated.
- Out of scope: the app's tool that sets the gate (the adopting app's own change).

## Decisions (auto)
- A soft expander (ratio 4, knee by default) with a range rather than a hard gate: the owner asked for the room lowered
  "a little", fading, never cut to silence; 15 dB by default.
- Attack 3 ms keeps a hit's attack (measured: the clap's loudest window within 0.5 dB); release 300 ms lets the hit's
  tail ring out and the room fade down.
- Threshold halfway in dB between the median 20 ms peak (the room, where the sound spends most of its time) and the
  loudest window; off below 9 dB of contrast, so a steady sound is never pumped.

## Notes
- research skipped: the change extends the level added the day before (`2026-12-21-marketing-kit-segment-level`),
  whose research covers the speech track; the filter was tried on a generated room with claps before the plan.
- frame skipped: the owner named the behaviour and the gap is a missing knob.
