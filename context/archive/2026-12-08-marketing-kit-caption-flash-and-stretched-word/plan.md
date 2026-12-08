# Plan: marketing-kit-caption-flash-and-stretched-word

## Approach
- `footage/captions.ts`: `CAPTION_YIELD_MIN_SECONDS`, `isCaptionLostToYield`; `CAPTION_SECONDS_PER_LETTER`,
  `CAPTION_WORD_MIN_CAP_SECONDS`, `toSayableWord`, applied in `getFootageCaptionChunks`.
- `footage/draft.ts`: no events for a lost card. `footage/compose.ts`: no element and no tweens for a lost card.
- Exports in `src/index.ts`, CHANGELOG 0.58.0, version bump with the lockfile and the deploy tool's accepted range.

## Phases
### Phase 1: no flash, no stretched card (test-after)
- Tests: `caption-flash-and-stretched-word.test.ts` (see change.md, Done).
- Done when: the new tests pass and fail without the fix; typecheck, lint, the marketing-kit footage suites pass.

## Progress
- [x] Phase 1: no flash, no stretched card (`npx vitest run tools/marketing-kit/src/footage`: 67 files, 1261 tests
  pass; 11 of the 13 new tests fail with `captions.ts`, `draft.ts`, `compose.ts` and `index.ts` at 0.57.0)
