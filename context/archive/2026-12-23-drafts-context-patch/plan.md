# Plan: drafts-context-patch

## Approach
One phase, tests first in `tests/drafts.test.ts`: a revision with `contextPatch` stores the merged context and the
model's prompt sees it; an edit with `contextPatch` (changed and unchanged text); `updateDraftContext` merges,
removes `null` keys, refuses a decided draft, a stale `expectedVersion`, an unknown id and a merged context over the
limit, and adds no version. Then the code in `src/server/drafts.ts`: a `contextPatchSchema`, a pure `mergeContext`,
the patch applied inside `appendVersion`'s transaction on the locked row, and `updateDraftContext` with the same lock
and checks.

## Phases
### Phase 1: a draft's context follows its versions
- Tests first, then `src/server/drafts.ts`, `src/server/index.ts`, `src/contract.ts` docs, README, CHANGELOG 0.4.0,
  `package.json`, `module.json`, `src/index.ts` version, lockfile version.
- Done when: the drafts tests, tests/repo, typecheck and lint pass.

## Progress
- [x] Phase 1: a draft's context follows its versions (c844e0a; tests first, 5 red then green: drafts tests 73 passed, tests/repo passed, typecheck, ESLint and the language gate green locally)
