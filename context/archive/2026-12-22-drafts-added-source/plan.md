# Plan: drafts-added-source

## Approach
One phase, test first: `addDraft` then `getDraft` gives `versions[0].source === "added"`; `createDraft` keeps
`generated`; a migration test shows an old app-written row is relabelled and a model-written one is not.

## Phases
### Phase 1: an app-written first version has the source `added`
- Tests first (`tests/drafts.test.ts`): the new source on `addDraft`, the existing `generated` on `createDraft`, the
  database accepts `added`.
- `contract.ts`, `schema.ts`, `server/drafts.ts` (`NewDraft.source`), `messages/en.ts`, `migrations/0002_*.sql`,
  README §1 and §5, CHANGELOG.
- Done when: the drafts tests, the repository tests, typecheck and lint pass.

## Progress
- [x] Phase 1: an app-written first version has the source `added` (12a8b54; tests first, 2 red then green: drafts tests 64 passed incl. the 0002 relabel test, tests/repo passed, typecheck and lint green locally)
