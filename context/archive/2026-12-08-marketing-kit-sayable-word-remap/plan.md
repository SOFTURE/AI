# Plan: marketing-kit-sayable-word-remap

## Approach
- `footage/words.ts`: `toSayableWord`, `CAPTION_SECONDS_PER_LETTER`, `CAPTION_WORD_MIN_CAP_SECONDS` (moved from
  `captions.ts`, which re-exports them).
- `footage/edl.ts`: `remapWords` reads each word through `toSayableWord`.
- CHANGELOG 0.58.1, version bump with the lockfile.

## Phases
### Phase 1: a stretched word kept by its sayable part (test-after)
- Tests: three `remapWords` tests in `edl.test.ts` (see change.md, Done).
- Done when: the new tests pass and fail without the fix; typecheck and the marketing-kit suite pass.

## Progress
- [x] Phase 1: a stretched word kept by its sayable part (`npx vitest run` in tools/marketing-kit; `tsc --noEmit` clean)
