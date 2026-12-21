# Plan: files-picked-session-without-uri

## Phase 1 (TDD)
- Test: Google's picked answer without `pickerUri` reads as `mediaItemsSet: true`, `pickerUri: null`; a new session
  without it fails; the fake answers a picked session without it.
- Code: `pickerUri` optional in the schema, `PickerSession.pickerUri: string | null`, `NewPickerSession`, export.
- Version 0.14.3, changelog.
Done when: `npx vitest run modules/files/tests/photos-picker.test.ts` passes; typecheck and lint pass; CI green.

## Progress
- [x] Phase 1: 28 tests passed; `npm run typecheck` clean.
