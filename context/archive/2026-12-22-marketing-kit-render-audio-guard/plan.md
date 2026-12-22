# Plan: marketing-kit-render-audio-guard

## Approach
One phase, tests first.

## Phases
### Phase 1: guarded music and effect inputs
- Tests first: the argument tests of `buildMusicArgs` (`render.test.ts`), `buildFilmMixArgs` (`film-mix.test.ts`)
  and the draft's music input (`draft.test.ts`) expect the guard before those inputs; with ffmpeg, the music track
  fails on a concat list handed in as the music file (`local-media.test.ts`).
- Code: the three argument builders; README, CHANGELOG 0.77.5, version and lockfile entry.
- Done when: the marketing-kit tests, typecheck and lint pass.

## Progress
- [x] Phase 1: guarded music and effect inputs (5055d9f; marketing-kit suite 2449 passed with the draft golden arguments updated for the guard, typecheck and lint green locally)
