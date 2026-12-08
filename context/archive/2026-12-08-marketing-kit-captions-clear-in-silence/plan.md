# Plan: marketing-kit-captions-clear-in-silence

## Approach
- `compose/timeline.ts`: `CAPTION_BREAK_SECONDS` and `isCaptionBreak`; `captionChunks` ends a chunk before a word that
  follows a silence; `balanceCaptionGroups` treats a group after a silence as having no group before it (no join, no
  moved words) and skips the first-group evening out across one.
- `footage/captions.ts`: `phraseChunks` ends a phrase at a silence even after a kept word.
- Exports in `src/index.ts`, CHANGELOG 0.57.0, version bump with the lockfile and the deploy tool's accepted range.

## Phases
### Phase 1: cards break at a silence (TDD)
- Tests first: `timeline.test.ts`, `captions.test.ts`, `draft.test.ts` (see change.md, Done); the evening-out tests'
  fixture words move from 10 s apart to one a second (they never meant a silence).
- Done when: the new tests pass and fail without the fix; typecheck, lint, the marketing-kit unit suites pass.

## Progress
- [x] Phase 1: cards break at a silence (`npx vitest run tools/marketing-kit/src/compose/timeline.test.ts
  tools/marketing-kit/src/footage/captions.test.ts tools/marketing-kit/src/footage/draft.test.ts`: all pass; 16 new
  tests fail with `timeline.ts`, `captions.ts` and `index.ts` at 0.56.0)
