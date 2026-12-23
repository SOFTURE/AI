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
- [x] Phase 1: seeded fixtures (7289557; red before: unseeded `engine-rev` failed the clip rule in 5 of 200 measured seeds, e.g. seed 129 gives 1.18 s of speech; after: the same seeded fixture renders byte-identical twice (md5 `0bbf3e49…`), `npx vitest run tools/marketing-kit/src/footage/speech-activity.test.ts` 20 of 20 runs green with 22 tests each, ESLint and `npm run typecheck` green)
