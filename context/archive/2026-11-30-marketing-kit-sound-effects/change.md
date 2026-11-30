---
change_id: marketing-kit-sound-effects
title: "marketing-kit: sound effects under the cut's transitions and the overlays' entrances, in the render and the draft"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-sound-effects
created: 2026-11-30
updated: 2026-11-30
---

## Intent

An adopting app wants short, quiet sound effects under a reel's transitions (whip, card, paper, stutter, zoom) and
under its overlays' entrances (a keyword's pop, a list point, a punch-in's soft hit, a note's tick), from a small
library of its own brand sounds, mutable per segment, per overlay and for the whole film. The kit should turn the cut
into those cues and play them in the render and the free draft alike, ducked under speech so an effect never masks
the voice, and offer a provider that generates a library sound with ElevenLabs Sound Effects.

## Context

- The kit already plays built-in sound events (`getFootageSfxCues`, `assets.sfx`) in the render's mix and
  composition; the draft played none.
- The EDL (version 2) carries segments with a `transition` and overlays of many kinds; neither could name a sound.
- The app keeps the library (names to files) and decides when a paid sound is generated.

## Constraints

- Without `soundEffects` the render and the draft are byte-identical to 0.45.1.
- A cue that starts inside speech peaks at least 6 dB under the voice, whatever the settings say.
- A name without a file never fails a render: it plays nothing and is logged.
- No test calls ElevenLabs; the provider is tested on a fake `fetch`.

## Notes

- Requested by an adopting app's roadmap (sound effects under cuts and animations).
