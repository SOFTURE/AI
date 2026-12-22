---
change_id: marketing-kit-render-audio-guard
title: "marketing-kit: the render reads music and sound effects only as listed audio containers"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`prepareFootage` checks a film's music file (0.77.4), but the render and the draft read the music file and the sound
effect files again with ffmpeg's full set of demuxers, so a file swapped after the check, or an effect file nobody
checked, is not guarded. The render should read them only as listed audio containers too. Part of the package
review in #1876.

## Context
- `buildMusicArgs` (`src/footage/render.ts`) builds the music track for `renderFootage` and the draft.
- `buildFilmMixArgs` (`src/footage/film-mix.ts`) mixes the speech, the music and the sound effect files.
- `getDraftSound` (`src/footage/draft.ts`) mixes the music into a draft when there is no prepared mix.
- `getInputGuardArgs(AUDIO_CONTAINERS)` (`src/footage/probe.ts`, 0.77.4) gives the input options.

## Scope
- The guard before the music input of `buildMusicArgs`, the music and effect inputs of `buildFilmMixArgs` and the
  draft's music input.
- README: the lower-level helpers take files already accepted by `probeFile` or `probeAudio`.
- CHANGELOG, patch version 0.77.5.

## Decisions (auto)
- The speech input stays unguarded: it is the kit's own file. Clip inputs of the render read the kit's normalized
  copies, so they need no guard either.

## Notes
- research skipped: the render's inputs were traced for the 0.77.4 change this one completes.
- frame skipped: the finding names the gap and its fix.
