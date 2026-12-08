---
change_id: marketing-kit-sound-map
title: "marketing-kit: a sound's map (tempo, beats, drop, sections, hits, silences, words)"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-sound-map
created: 2026-12-08
updated: 2026-12-08
archived_at: 2026-12-08
---

## Intent
A film cut to a chosen piece of music (a trend's sound, a library track) knows where it can cut: the tempo and the
beats with their downbeats, the drop, the sections and their energy, the strong hits, the silences, and the words of a
spoken sound ("no ... yes") placed in the span's time.

## Context
An adopting app adds a reel kind whose whole sound is one chosen track, the owner's ordinary footage cut to it. The kit
measured loudness and mixed music but read no tempo, beats or sections from a track; the only word times came from a
transcription of speech.

## Constraints
- Inside the kit, package-tested; no new dependency and no paid call (the words come from the caller's transcription).
- Fixtures synthesized in the tests (clicks at known tempos, a quiet pad with a known drop); no downloaded music.
- A click track's beats within one frame of a 30 fps film; a drop within 0.1 s.
- Cheap on a shared server: one ffmpeg decode of the span (mono, 22.05 kHz), the rest linear passes over the samples.

## Decisions (auto)
- Onsets from the energy rise over two 5.8 ms hops (full band and a 30-150 Hz kick band), each placed on its attack
  (the first 1 ms block over half the local peak): exact enough for the one-frame bar without an FFT.
- Tempo from the onset strength's autocorrelation (smoothed over 40 ms, so a slightly early or late beat still counts),
  leaning towards 120 BPM against octave errors; the phase from the onset whose grid meets the most onset strength;
  each beat tracked onto the nearest onset (within 15 % of a beat), stopping after four misses, so no beats are invented
  in a silence before or after the music.
- Downbeats: every fourth beat from the loudest phase (an accent, a kick).
- Drop: the largest two-seconds-after-against-two-before rise of loudness of at least 6 dB, placed on its strongest
  onset; sections split at the drop and at other changes of 6 dB, at least 2 s long.
- Words: the caller's transcription of the whole file placed in the span by `toSoundWords`.

## Notes
- research skipped: the gap is in Context; the kit's sound helpers (`sound-analysis.ts`) and the motion measure's
  pattern (one ffmpeg pass, pure analysis, fake runner in tests) were read for the shape.
- frame skipped: a new block with a clear consumer.
