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
- [x] Phase 1 (ba01521): `codeql.yml`, `scripts/ci/codeql-languages.mjs` and `tests/repo/codeql-workflow.test.ts`
  removed; the listing tests moved to `tests/repo/ci-changed-files.test.ts` (4 tests) and pass with
  `ci-affected.test.ts`; ESLint clean; no reference to `codeql.yml` or `CODEQL_ADVANCED_SETUP` left outside archives.
- [x] Phase 2: after PR #2211 (82cf805) the archived roadmap's entry reads `— carried to #2209 — declined: #2210`, the
  CU-3 row and item block are `dropped`, the Summary row and estimate line say so. `context_state.py print`: empty
  `owner_queue` (the file itself is written by the roadmap-sync workflow on master, `cloudState: "action"`); doctor OK.
- Minutes: CodeQL stays on default setup, about 1,067 a week as measured in `codeql-advanced-setup`; no saving.
