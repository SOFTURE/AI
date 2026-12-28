---
change_id: marketing-kit-sound-tempo
title: "marketing-kit: sound effects and music take a tempo"
status: archived
roadmap_item: null
branch: claude/marketing-kit-sound-tempo
created: 2026-12-19
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
An adopting app speeds up more than speech: a sound effect (`sfx` on a segment or an overlay) and the film's music
take a `tempo` (0.5 to 2) with `pitch: "keep"` (the clip tempo's stretch, pitch and formants kept) or `"follow"` (a
plain speed change, the pitch moving with it). A stretched sound lasts its length divided by the tempo on the film's
timeline. Without a tempo every argument, cue and mix is exactly as before.

## Context
- 0.70.0 gave footage clips a `tempo` and `stretchAudio` for any sound file (`tempo.ts`).
- Sound effects are planned in film time (`planSoundEffects`) and played by the film's mix (`buildFilmMixArgs`) in the
  render and the draft; the music is looped, ducked and faded per build (`buildMusicArgs`) from its source file (a
  local file, or bought music from the paid cache).

## Scope
- `SOUND_PITCHES`/`SoundPitch`, `getSoundTempoFilter` (keep: `rubberband`/`atempo`; follow: `asetrate` and resample),
  `stretchAudio` with `pitch`; `sfxSchema` `tempo` and `pitch`; `FootageSfxCue.tempo`/`pitch`; `planSoundEffects`
  (played length); `buildFilmMixArgs` (`stretch`, the cue's filter); `FootageMusic.tempo`/`pitch`; `buildMusicArgs`
  (`tempo`, `pitch`, `stretch`); the render and the draft pass them; config schema; tests; README, CHANGELOG 0.71.0.
- Out of scope: the adopting app's tools and settings (its own change).

## Decisions (auto)
- The stretch is a filter of the build that already re-encodes the sound (the music track, the film's mix), not a new
  file: the bought music stays cached by its source and is never bought again for a tempo.
- `pitch: "follow"` is `aresample=48000,asetrate=round(48000*t),aresample=48000`: the classic sped-up sound.
- A cue's tempo filter runs before its trim, so `dur` is in played seconds; a cue at tempo 1 keeps the old filter string.
- The composition's own `<audio>` elements play the files as they are; the finished film carries the mix, which is
  stretched (every footage film has a mix stage unless it sets `mixLoudness: null`).

## Notes
- research and frame skipped: the path was read end to end while planning (`sound-effects.ts`, `film-mix.ts`,
  `render.ts` `buildMusicArgs`, `pipeline.ts` and `draft.ts` music and mix tracks, `tempo.ts`).
- Archived 2026-12-28: sound effects and music take a `tempo` with `pitch: "keep"` or `"follow"` (marketing-kit 0.71.0); the skills 0.56.0 doctor (`change-not-archived`) found the folder still in context/changes/, so it was archived with the skills bump (#2143).

## Done
- `tempo` on `sfx` and on the film music (`sound-effects.ts`, `sound-map.ts`), 23 tests in `sound-tempo.test.ts`; released in marketing-kit 0.71.0.

## Roadmap handoff
- **Status:** done
- **Done:** sound effects and music take a `tempo` with `pitch: "keep"` or `"follow"` (marketing-kit 0.71.0)
