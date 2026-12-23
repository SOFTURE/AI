# Plan: auth-safe-next-path-dot-segments

## Approach
One phase, test first: the three inputs from the issue fall back; then the check on the normalised path.

## Phases
### Phase 1: check the normalised path
- Test first (`modules/auth/tests/safe-next-path.test.ts`): `/.//evil.example`, `/a/..//evil.example`,
  `/%2e//evil.example` fall back; a dot segment that stays on the app still normalises.
- `safe-next-path.ts`: refuse a normalised path starting with `//` or `/\`.
- CHANGELOG `## Unreleased` entry.
- Done when: auth tests, typecheck and lint pass.

## Progress
- [x] Phase 1: check the normalised path (fd596dc; red first: 4 of 22 failed in `safe-next-path.test.ts`; after:
  `npx vitest run modules/auth` 573 passed, `npm run typecheck` and ESLint green)
