# Plan: marketing-kit-people-detector-faster

## Approach
One phase. The values must not change, so the test comes first and passes on today's code: every kind of
convolution against the tap-by-tap walk kept in the test, bit for bit, and the whole network's outputs against hashes
recorded from 0.84.2. Then the loops change under it.

## Decisions (auto)
- D1 Four input channels per pass for 1 × 1 at stride 1 (measured faster than eight); the nine taps of a 3 × 3 with
  one cell of padding in one pass over the cells that read no padding, edge cells tap by tap; every other shape keeps
  the tap-by-tap walk.
- D2 The oracle is of another kind than the code: the plain walk in the test file, and recorded hashes. No duration
  is asserted; the numbers go to the changelog.
- D3 Patch release 0.84.3 after the merge; `@softure-ai/deploy`'s range already accepts ^0.84.0.

## Phase 1: fewer passes, the same values (golden test first)
- Files: `tools/marketing-kit/src/og/people.ts`, `tools/marketing-kit/tests/og/people-conv.test.ts`,
  `tools/marketing-kit/CHANGELOG.md`, `tools/marketing-kit/README.md` (only if it states the detector's time),
  `tools/marketing-kit/package.json`, `package-lock.json`.
- Test: 45 shapes (1 × 1 over 1 to 13 channels, grouped, at stride 2; depthwise and full 3 × 3 at stride 1 and 2 on
  maps from 1 × 1 to 8 × 9; stride 3, no padding, two cells of padding, 5 × 5, 2 × 2) equal the plain walk bit for
  bit; the network's three outputs on the reference input hash to the values recorded from 0.84.2.
- Done when: the test passes before and after the change; the existing detector tests pass unchanged; typecheck,
  lint and the package's tests pass.

## Progress
- [ ] Phase 1
