---
change_id: marketing-kit-segment-level
title: "marketing-kit: a segment's own sound level (gain, peak limiter, match to a reference)"
status: archived
roadmap_item: null
branch: claude/marketing-kit-segment-level
created: 2026-12-21
updated: 2026-12-21
archived_at: 2026-12-21
---

## Intent
An adopting app's sound reel opens on a clip's own sound (a crowd jumping, claps, landings) and then plays music. The
owner hears the clip as louder than the music and wants it quieter, but the EDL has no way to set the level of a
segment's own sound: `audio.ownVolume` only lays the picture clip's sound under a borrowed one, so pointing `audio` at
the segment's own clip at 0.3 plays the same sound twice (1.0 + 0.3), and a draft measured no change. The loudness of
such a clip lives in its transients: it measures about 10 LU under the music integrated, yet sounds louder.

## Context
- `buildSpeechArgs` cuts each segment's sound (its own or `audio`'s), mixes `ownVolume` and `bed` layers under it and
  fades the cut; the speech track then goes through declick and one linear loudness gain (`normalizeLoudness`), so a
  per-segment gain before that pass keeps its balance.
- The mix stage already limits at 4x the film's rate with `alimiter` (`getMixFilter`); the same shape holds a true
  peak here.

## Scope
- `EdlSegment.level { gainDb, peakCeilingDb?, match? }` (schema, `validateEdl`, `diffEdl`), applied in
  `buildSpeechArgs` after the layers are mixed and before the fades.
- `resolveSegmentLevels`: a match becomes a plain gain from the reference span's and the segment's loudest short-term
  loudness (EBU R128 3 s), measured on the segment exactly as the speech track plays it; called by the draft and the
  render pipeline before the speech track, logged.
- CHANGELOG 0.75.0, version, deploy's peer range, `schema/edl.schema.json` regenerated.
- Out of scope: the app's tools that set the level (the adopting app's own change).

## Decisions (auto)
- Matching by the loudest short-term loudness rather than integrated: the owner's complaint is perceived loudness of
  transients; an integrated match would have raised the clip by 10 dB.
- The limiter aims 0.3 dB under its ceiling: resampling back to 48 kHz adds a little inter-sample overshoot.
- `buildSpeechArgs` throws on an unresolved match instead of ignoring it, so a forgotten resolve never plays silently
  at the wrong level.

## Notes
- frame skipped: the problem is a measured gap (no level knob), the fix is the knob.
