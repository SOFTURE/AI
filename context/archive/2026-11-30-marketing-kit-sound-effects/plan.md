# Plan: marketing-kit-sound-effects

## Approach
The EDL names a sound per segment and per overlay (`sfx`: `{ name, volume?, offset_seconds? }` or `none`); the film
passes its library and defaults (`FootageSoundEffects`). A pure planner (`planSoundEffects`) turns the cut, its
resolved overlays and its words into `SoundEffectCue`s (the existing `FootageSfxCue` plus name, moment, source),
ducked under speech with an absolute cap. The render copies the files into its assets and plays the cues through the
same mix and composition as the built-in events; the draft mixes them in its mix stage or premixes them into its
speech track.

## Phases
1. **Schema and planner (TDD).** `sound-effect-schema.ts`, `sfx` on segments and overlays, `sound-effects.ts`
   (moments, leads, cap, `planSoundEffects`, `describeSoundEffects`, `planCutSoundEffects`, `copySoundEffects`).
   Done when: unit tests cover defaults, own sounds, `none`, offsets, clamps, the film's end, missing names, list
   points, a note's tick, ducking and the cap.
2. **Render and draft.** `soundEffects` on `renderFootage` and `renderFootageDraft`; composition `<audio>` for the
   cues; the draft's premix without a mix stage. Done when: compose test shows the audio element; draft
   integration tests (ffmpeg) with and without `mixLoudness` hear the effect; a mix test measures the effect's peak
   at least 6 dB under a -6 dBFS voice.
3. **Provider.** `SoundEffectsProvider`, `createElevenLabsSoundEffectsProvider`, `getSoundEffectSeconds`. Done when:
   fake-`fetch` tests pin the request and the error path.
4. **Docs and release.** Exports, EDL JSON schema, README, CHANGELOG, `release:version marketing-kit minor`.

## Done when
- Typecheck, lint, language gate and the kit's suite green.

## Progress
- [x] 1 Schema and planner: `sound-effects.test.ts` (planner cases).
- [x] 2 Render and draft: `compose.test.ts` (`sfx1` audio element), `sound-effects.test.ts` (draft with and
  without `mixLoudness`, the -6 dB margin measured with ffmpeg).
- [x] 3 Provider: `elevenlabs.test.ts` (3 tests).
- [x] 4 Docs and release: exports, `schema/edl.schema.json`, README, CHANGELOG, 0.47.0 (renumbered: a parallel release took 0.46.0).

## Decisions (auto)
- The cap under speech is absolute (`MAX_SOUND_EFFECT_UNDER_SPEECH` 0.25, -12 dB), not only a share of the volume:
  a share alone let a loud setting break the 6 dB margin (the first margin test measured -14 dB).
- A note's tick keeps the film's default when the note names its own entrance sound; only `none` silences it.
- No render-level (Chromium) test of the wiring: the render's two lines reuse the tested planner, copy and
  composition paths; the draft's integration tests cover the mix.
- The kit never calls the provider itself: the app decides when a paid sound is made.
