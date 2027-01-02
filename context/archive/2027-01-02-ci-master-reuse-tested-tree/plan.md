# Plan: ci-master-reuse-tested-tree

## Approach
- New `scripts/ci/tested-base.mjs`: pure `findTestedBase({ firstParents, runs })` (newest first-parent ancestor with
  a successful ci run on master; a failed full run (schedule or manual) on the way, or none within the window,
  answers "all") and `isSameTestedTree({ head, base, tested })` (tree and first parent equal, first parent is the
  base); plus the API readers (master runs, merged PR, PR runs, the "Tested merge commit" step, `git/commits`).
- `scripts/ci/affected.mjs`: with `CI_REUSE_WORKFLOW` set (ci.yml only) a push to master first looks for a reuse
  (`reused=true`, `reused-run=<url>`, a notice and a step summary naming that run); else compares `<green base>...HEAD`
  instead of `before...after`. Any failure answers "everything runs", as today.
- `.github/workflows/ci.yml`: `changes` checks out 50 commits, has `actions: read`, records `Tested merge commit
  ${{ github.sha }}`, outputs `reused`; `static`, `workflows`, `build`, `test` need `changes` and skip on a reuse;
  `test` uses `test-paths` on every event (empty = whole suite); a daily `schedule` runs everything.
- Comments in ci.yml, release.yml, master-gates.mjs and scripts/release/README.md say what a green master run now
  means. master-gates.mjs keeps its rule (a successful push run).
- Tests: `tests/repo/ci-tested-base.test.ts` (decisions), `ci-affected.test.ts` and `ci-workflows.test.ts` (the
  workflow wiring).

## Decisions (auto)
- D1 Base = newest green first-parent ancestor (not `before`): keeps "green = tested" by induction (research §3).
- D2 A failed schedule/manual run on the way answers "all": a red full run is not hidden by later reached scopes.
- D3 The PR run names its merge commit in a step name: the only field of a run the API keeps (research §4); no
  artifact, no extra job.
- D4 No waiting for a running predecessor: the walk takes the older green commit and tests a larger scope instead
  of holding a runner.
- D5 Daily full run at 03:17 UTC (`schedule`), the same workflow, so its failure is visible where the release reads.
- D6 The gates static, actionlint and build still run on every non-reused push (cheap, and the release build needs a
  buildable tree). CU-4 may fold them later.
- D7 The window is 30 first-parent commits and the 100 newest master runs; beyond that everything runs.

## Phase 1: decisions and script (red first)
- Red: `ci-tested-base.test.ts` against the missing module.
- Then `tested-base.mjs` and the `affected.mjs` wiring; tests for the base walk, the reuse match and the outputs.
- Done when: the new and the existing ci repository tests are green.

## Phase 2: workflow wiring
- ci.yml as above; `ci-affected.test.ts` / `ci-workflows.test.ts` updated (schedule trigger, gates skip only on a
  reuse, `test-paths` on every event, the tested-commit step). Comments in release docs.
- Done when: typecheck, lint (with the language gate), repository tests green; actionlint clean in CI.

## Risks and rollback
- A wrong reuse would let a release skip its gates on an untested tree: guarded by the identical tree + identical
  green base, and the daily full run. Any API or git failure runs everything.
- Rollback: revert the PR; master runs go back to the whole suite.

## Progress
- [x] Phase 1 (b6ebc91): red first (`tests/repo/ci-tested-base.test.ts` failed: no `scripts/ci/tested-base.mjs`),
  then `findTestedBase`, `isSameTestedTree`, `readTestedCommit`, `planMasterPush` and the `affected.mjs` wiring
  (`CI_REUSE_WORKFLOW`, `reused`, `reused-run`, notice and step summary). Checked against the live repository: the
  push of 78cb209 finds its tested base 5219ac0 (its first parent, green), no reuse (older PR runs carry no step).
- [x] Phase 2 (a549e51): ci.yml (`schedule` 03:17 UTC, `changes` with 31 commits, `actions: read`, the
  `Tested merge commit` step, `reused` output; static, actionlint, build and test skip only on a reuse; `test-paths`
  on every event), comments in release.yml, master-gates.mjs and scripts/release/README.md;
  ci-affected, ci-workflows and release-workflow tests updated. Gates: typecheck, lint (ESLint + language gate)
  green; repository tests 48 files passed (deploy-workflows needed `openssh-client` in the container).
- [x] Minutes a week of master ci: before 2,456 (51 runs, about 48 min each; #2187 report, whole baseline about
  7,302). After, estimated from research §5: about 38 reused runs at about 1 min, 13 reached-scope runs at about
  20 min and 7 daily full runs at about 48 min, so about 650 to 1,000 minutes, saving about 1,450 to 1,800.
  Pull request runs keep every job (their gates now start after `changes`, about half a minute later).
  The after figure is measured at the next check (weekly `ci-usage` report and `ci-usage-check.yml`), per the
  owner's word in issue #2194.
