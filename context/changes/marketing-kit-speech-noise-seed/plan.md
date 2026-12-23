# Plan: marketing-kit-speech-noise-seed

## Approach
One phase in the test file only.

## Phases
### Phase 1: seeded fixtures
- Add `seed=192` to every `anoisesrc` in `tools/marketing-kit/src/footage/speech-activity.test.ts` (wind, gusts,
  engine idle, engine rev, near silence, wind under speech), named once as a constant with the measured margin.
- The wind and engine tests assert `hasSpeech: false`, `speechSeconds: 0`, `segments: []`.
- Done when: the file passes 20 runs in a row (`npx vitest run tools/marketing-kit/src/footage/speech-activity.test.ts`),
  `npm run typecheck`, `npm run lint` pass.

## Progress
