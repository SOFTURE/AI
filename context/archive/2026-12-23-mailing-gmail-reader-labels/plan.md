# Plan: mailing-gmail-reader-labels

## Approach
One phase, the failing test first.

## Phases
### Phase 1: several labels
- Tests (red first): `gmailReader({ labelIds: ["INBOX", "SPAM"] })` lists history without `labelId`, keeps ids whose
  message has one of the labels (or no labels), drops the rest (a sent message), lists each id once across pages, and
  keeps the page-limit cursor; one label keeps the `labelId` filter; `labelId` still works; both options or an empty
  list throw.
- `GmailReaderOptions.labelIds`, `labelId` deprecated; resolve once; `listChanges` filters client-side when there
  are several labels. README "Readers", CHANGELOG `## Unreleased`.
- Done when: `npx vitest run modules/mailing/tests/gmail-reader.test.ts` passes; typecheck, lint green.

## Progress
- [x] Phase 1: several labels (9109ace12; red first: 3 new tests failed; after: `npx vitest run modules/mailing` 1021 passed, typecheck and ESLint green)
