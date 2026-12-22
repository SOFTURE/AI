# Plan: drafts-delete-subject

## Approach
One phase, tests first: two drafts (one superseded, one pending with an edit) for a subject plus a draft of another
subject; `deleteDrafts` removes the subject's drafts and all their version rows and leaves the other subject. The
privacy contributor clears the user's ids and leaves other users'.

## Phases
### Phase 1: a subject's drafts can be deleted, and a deleted user's ids are cleared
- Tests first (`tests/privacy.test.ts`): `deleteDrafts` with and without `kind`, bad input, an approved draft whose
  queued send is skipped afterwards; `deleteUserData` through the module's contributor.
- `src/server/drafts.ts` (`deleteDrafts`), `src/server/privacy.ts`, `src/server/index.ts`, `src/index.ts` and
  `module.json` (privacy flag, 0.3.0), `package.json`, lockfile version, README, CHANGELOG 0.3.0.
- Done when: the drafts tests, the repository tests, typecheck and lint pass.

## Progress
- [x] Phase 1: a subject's drafts can be deleted, and a deleted user's ids are cleared (3f4aa56; tests first, 6 red then green: drafts tests 68 passed, tests/repo passed, typecheck and lint green locally)
