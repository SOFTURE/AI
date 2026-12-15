# Plan: roadmap-sync-action

## Approach
Set `worktree.cloudState` to `"action"`. Move the `context-doctor` job into `.github/workflows/doctor.yml`. Add
`.github/workflows/roadmap-sync.yml`: the installer's workflow, with the skills version read from the lockfile and
the sync commit landed through a bot pull request squash-merged at once, then `doctor.yml` dispatched on master.
Repository tests pin both workflows.

## Decisions (auto)
- D1 Land the sync through a pull request (research option 2): the ruleset forbids direct pushes and the issue asks
  for no owner step if the bot can manage; it can open and merge a pull request with 0 required approvals.
- D2 The skills version comes from `package-lock.json` at run time, so a Dependabot bump of the skills moves the sync
  with it instead of leaving a pinned version behind.
- D3 `doctor.yml` replaces the job in `ci.yml` (same id, name and steps), so the sync's dispatch runs only the doctor.
- D4 The sync branch is `roadmap-sync/<run id>`, deleted by the merge (`delete_branch` through the API after merge).
- D5 AGENTS.md (project part) says threads check the sync commit instead of running `wt-roadmap.py open/stage/ready/done`.

## Phase 1: workflows and config (test-first)
- Files: `tests/repo/ci-workflows.test.ts`, `.github/workflows/doctor.yml`, `.github/workflows/roadmap-sync.yml`,
  `.github/workflows/ci.yml`, `context/workflow.json`, `AGENTS.md`.
- Done when: new tests (doctor.yml runs on pull requests, master and on demand with the `context-doctor` job; ci.yml
  no longer has it; roadmap-sync.yml runs on master pushes, one at a time, runs `softure-skills roadmap-sync`, lands
  it through a pull request and dispatches `doctor.yml`) fail before and pass after; `npx softure-skills doctor`
  clean with `cloudState: "action"`.

## Verification
- `npx vitest run tests/repo/ci-workflows.test.ts tests/repo/pinned-actions.test.ts`; doctor; typecheck; lint;
  actionlint in CI. After the merge: the `roadmap-sync` run on the merge commit is green, `doctor.yml` green.

## Progress
- [x] Phase 1: workflows and config (2c1631e); the new tests failed before the workflows existed (no tests collected:
  `roadmap-sync.yml` and `doctor.yml` missing) and pass after (48/48, `npx vitest run tests/repo/ci-workflows.test.ts
  tests/repo/pinned-actions.test.ts`). `npx softure-skills doctor`: context/ contract OK with `cloudState: "action"`.
  `npx softure-skills roadmap-sync --dry-run` on the branch plans only `context/state.json` (this open change), so
  the workflow's sync step works against this repository. Typecheck, ESLint and the language gate green.
