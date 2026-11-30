# Plan: ci-master-runs-complete

## Approach
`ci.yml` gets a concurrency group per commit for push events (`ci-master-<sha>`), so no master run cancels another;
pull request and manual runs keep `ci-<pr number or ref>` and cancel their superseded run. A repository test pins
both. `e2e.yml` is not read by releases and stays as it is.

## Decisions (auto)
- D1 Group by `github.sha` only for `push` events (the only push trigger is master).
- D2 No change to `release.yml` or `master-gates.mjs`: their fallback stays for failed runs.

## Phase 1: concurrency group (test-first)
- Files: `tests/repo/ci-workflows.test.ts`, `.github/workflows/ci.yml`.
- Done when: a new test asserts the push group contains `github.sha` and fails before the workflow change; it passes
  after; actionlint accepts the expression.

## Verification
- `npx vitest run tests/repo/ci-workflows.test.ts`; `npm run lint`; actionlint in CI.
- After the merge: two quick merges on master both finish their `ci.yml` run (read from the Actions API), and the
  next tag release shows the notice "This commit passed ci.yml on master".

## Progress
- [x] Phase 1: per-commit push group in `ci.yml` and its repository test (461d0fb); the new test failed
  before the workflow change (1 failed, 36 passed) and passes after (37/37,
  `npx vitest run tests/repo/ci-workflows.test.ts`); typecheck, ESLint and the language gate green in the hooks;
  actionlint runs in the pull request CI.
