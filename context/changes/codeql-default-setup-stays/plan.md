# Plan: codeql-default-setup-stays

## Approach
- Delete `.github/workflows/codeql.yml`, `scripts/ci/codeql-languages.mjs`, `tests/repo/codeql-workflow.test.ts`.
- Keep `scripts/ci/changed-files.mjs` (used by `affected.mjs`); its listing tests move to
  `tests/repo/ci-changed-files.test.ts`.
- After PR #2211 is on master: settle `oq-c5dec09018` at its source in the archived roadmap
  (`— declined: #2210`), regenerate `context/state.json` with the script in the same commit, doctor green.

## Phase 1: remove the workflow
- Done when: `tests/repo` green, ESLint, typecheck, no reference to `codeql.yml` / `CODEQL_ADVANCED_SETUP` outside
  archives.

## Phase 2: settle the owner entry
- Done when: the entry is ticked `— declined: #2210`, `context/state.json` no longer lists it, doctor OK.

## Progress
- [ ] Phase 1
- [ ] Phase 2
