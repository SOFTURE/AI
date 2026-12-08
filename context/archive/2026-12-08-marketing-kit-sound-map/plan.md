# Plan: marketing-kit-sound-map

## Approach
- `src/footage/sound-map.ts`: `mapSoundSamples` (pure), `mapSoundFile` (one ffmpeg decode, a fake runner in tests),
  `buildSoundMapArgs`, `readMonoFloats`, `fitBeatSeconds`, `toSoundWords`, `describeSoundMap`, the constants.
- Exports in `src/index.ts`, CHANGELOG 0.56.0, version bump with the lockfile and the deploy tool's accepted range.

## Phases
### Phase 1: the map (TDD)
- Tests: click tracks at 90, 100, 110 (under noise), 120, 128 and 150 BPM with every beat within one frame and the
  accented clicks as downbeats; a late start and an early stop with no beat in the silence; a tempo that wanders onto
  the real clicks; a drop at 3.9, 4.0 and 4.37 s within 0.1 s with the quiet intro and the drop section; a build into
  a drop; silence, sparse hits, an empty and a very short sound; the words in the span's time; the paragraph; the
  decode's arguments; the float reader; a fake ffmpeg run (success and failure, the decode removed); a real ffmpeg run
  on a generated click file read from 2 s.
- Done when: the file at 100 % statements and branches; typecheck and lint clean.

## Progress
- [x] Phase 1: the map (`npx vitest run tools/marketing-kit/src/footage/sound-map.test.ts --coverage`: 26 passed,
  100 % statements and branches of `sound-map.ts`; `npm run typecheck` clean; eslint clean)
