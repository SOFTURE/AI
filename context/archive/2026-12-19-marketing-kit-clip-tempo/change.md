---
change_id: marketing-kit-clip-tempo
title: "marketing-kit: a footage clip plays faster or slower, its pitch kept"
status: archived
roadmap_item: null
branch: claude/marketing-kit-clip-tempo
created: 2026-12-19
updated: 2026-12-19
archived_at: 2026-12-19
---

## Intent
An adopting app wants reels a little more dynamic: speech that was said slowly played at 1.25, and later any sound (a
voice track, a sound effect) at another speed. A footage clip takes `tempo` (0.5 to 2): the picture and the sound play
faster or slower with the pitch kept, and the words, the cut and everything timed on them follow in played seconds.

## Context
- `buildNormalizeArgs` is the one place a clip's picture and sound are re-encoded for both the draft and the render.
- The speech track, the isolator and the speech to text read each clip's sound from its source (`prepareClipSounds`,
  `-ss trim.start -t duration`), not from the normalized clip; transcripts and cleaned voices are cached by the source's
  bytes and trim.
- The cut (`buildEdl`), captions, overlays, declick and the mix read clip seconds from `PreparedClip.duration` and the
  words; music and sound effects sit on the film's timeline after the cut.

## Scope
- `FootageClip.tempo`, `MIN_CLIP_TEMPO`/`MAX_CLIP_TEMPO`, `tempo.ts` (`getClipTempo`, `findTempoProblem`,
  `toPlayedSeconds`, `scaleTimedWords`, `scaleTimeRange`, the filters, `findTempoStretch`, `stretchAudio`), the
  normalize graph, stamp and cache key, `PreparedClip.duration` in played seconds, `getSourceSeconds`,
  `applyClipTempos` in `transcribeFootage`, `isolateSpeechRanges`, the config schema; tests; README, CHANGELOG, 0.70.0;
  `tools/deploy` dev range.
- Out of scope: the adopting app's settings and tools (its own change).

## Decisions (auto)
- One time boundary: the normalized clip is the stretched one and the prepared clip's seconds are played seconds;
  paid steps stay in source seconds (cache keys unchanged), and their answers are scaled and stretched afterwards, so
  a tempo never buys a transcript or a cleaned voice again.
- `rubberband` with `formant=preserved` by default (pitch and timbre kept); `atempo` where ffmpeg lacks librubberband.
- Tempo 1 adds nothing anywhere: the same ffmpeg arguments, stamps and cache keys as a clip without one.
- Range isolation of a tempo clip is cut from its stretched sound in played seconds, under a key with the tempo.
- Any clip may take a tempo (talk or b-roll); `stretchAudio` is the same stretch for any sound file.

## Notes
- research and frame skipped: the path was read end to end while planning (`normalize.ts`, `pipeline.ts`,
  `clip-sound.ts`, `isolate-ranges.ts`, `draft.ts` declick on the cut speech).
