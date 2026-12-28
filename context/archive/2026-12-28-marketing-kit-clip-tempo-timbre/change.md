---
change_id: marketing-kit-clip-tempo-timbre
title: "marketing-kit: a clip's sound at a tempo keeps the voice's timbre"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-speech-tempo-timbre
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
A voice played faster (a clip's `tempo`, 1.1 or 1.25) sounds like the same voice, only quicker: the stretch of a
clip's sound must not change its timbre.

## Context
- Reported by an adopting app's owner (2026-12-28): after a speed-up of 1.1 or 1.25 the voice "sounds different".
- Clip sound was stretched with `rubberband=tempo=t:formant=preserved` (R2 engine, channels apart) when ffmpeg has
  it, else `atempo`.

## Constraints
- Music and sound effects keep `findTempoStretch` (rubberband for music, where it is better at large tempos).
- Tests use synthetic voices only; no recordings in the repository.
- Patch release (0.84.2): the API does not change; only the sound and a cache key.

## Notes
- `frame` skipped: the observation is measured and the cause isolated by measurement (research.md).

## Roadmap handoff
- **Status:** done
- **Done:** marketing-kit 0.84.2: clip sound at a tempo stretched with `atempo` (`CLIP_TEMPO_STRETCH`), rubberband
  channels together for music and sound effects.
