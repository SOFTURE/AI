# Research: marketing-kit-sound-effects

## How it works today
- `getFootageSfxCues(film, edl, sfx)` (`footage/compose.ts`) yields the built-in events (a `whoosh` transition, the
  end card's whoosh) as `FootageSfxCue { src, t, volume, dur }`; `pipeline.ts` mixes them through `buildFilmMixArgs`
  (`mix` stage) and the composition plays them as `<audio>` elements.
- `draft.ts` builds its mix with `sfx: []`; without `mixLoudness` it plays the speech and music tracks straight
  into the film, with no premix step.
- Transitions: `cut`, `fade`, `zoom`, `whoosh` and the drawn ones (`whip`, `card`, `paper`, `stutter`,
  `drawn-transitions.ts`, `STUTTER_FRAMES`). Overlays resolve to film time in `overlays.ts`
  (`ResolvedOverlay`, `getListItemTimes`, a note's `noteStyle` and `tickAt`).
- Speech spans: `getSpeechSpans(words, gap)` in `music.ts`, already used to duck the music.
- Providers: `providers.ts` declares the paid providers, `elevenlabs.ts` builds them on `fetch` with an API key.
- ElevenLabs Sound Effects: `POST /v1/sound-generation?output_format=mp3_44100_128`, body `{ text,
  duration_seconds (0.5-30), prompt_influence (0-1), model_id }`; models `eleven_text_to_sound_v2` (deprecated
  2027-03-01) and `eleven_text_to_sound_v3`.

## Touched
`edl.ts`, `overlay-schema.ts` (an `sfx` field), new `sound-effect-schema.ts` and `sound-effects.ts`, `compose.ts`,
`pipeline.ts`, `draft.ts`, `providers.ts`, `elevenlabs.ts`, `index.ts`, the EDL JSON schema, README, CHANGELOG.

## Risks
- The voice's peaks under a -14 LUFS chain sit at -6 dBFS or louder; an effect at -1 dBFS peak needs at least 7 dB
  of attenuation under speech to stay 6 dB below: an absolute cap of 0.25 (-12 dB) covers it.
- The draft without a mix stage has no place to add a cue: a premix into the speech track is needed.
