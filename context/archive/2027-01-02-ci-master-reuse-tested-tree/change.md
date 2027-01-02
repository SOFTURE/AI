---
change_id: ci-master-reuse-tested-tree
title: "A push to master does not test again what its pull request tested"
status: archived
roadmap: ci-usage
roadmap_item: CU-1
issue: null
branch: claude/project-thread-o7tpon
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
When the tree of a master push equals the tree of a merge commit whose pull-request ci run was green, the master run ends green at once and names that run; any other push runs only the areas and tests the push reaches (as a pull request does), and one full run a day keeps the whole suite on master.

## Context
Measured by issue #2187 (change `ci-usage-plan-2187`, the weekly `ci-usage` report and `ci-usage-check.yml`).
Item block of [`roadmap.md`](../../foundation/roadmap.md) (roadmap `ci-usage`, promoted on 2027-01-02 by issue #2190):

### CU-1: A push to master does not test again what its pull request tested
- **Change ID:** `ci-master-reuse-tested-tree`
- **Status:** ready
- **Outcome:** when the tree of a master push equals the tree of a merge commit whose pull-request ci run was green,
  the master run ends green at once and names that run; any other push runs only the areas and tests the push
  reaches (as a pull request does), and one full run a day keeps the whole suite on master.
- **Prerequisites:** —
- **Touches (estimate):** `.github/workflows/ci.yml`, `scripts/ci/affected.mjs`, `tests/repo/ci-workflows.test.ts`,
  `tests/repo/ci-affected.test.ts`.
- **Saves:** ~1,400 minutes a week (master ci is 2,456 minutes, 48 a run).
- **Risk:** the release gate reads master's ci conclusion: a reused result must belong to the identical tree; when
  in doubt the push runs everything.

## Constraints
- Nothing that runs before a merge, the release gate on master's ci, the deploy checks or security coverage is lost.
- No test is skipped, quarantined or loosened to save minutes.
- Record the minutes a week of the touched workflows before and after in `plan.md` → `## Progress`.

## Notes
- Taken from the backlog of the queued roadmap `ci-usage` when the owner started it (issue #2190, 2027-01-02).
- Baseline correction (issue #2191, PR #2193): four `ci` reruns carried 396 minutes of jobs copied from the earlier
  attempt, so the measured week is about 7,302 minutes, not 7,698. Compare before and after with the corrected
  `ci-usage` report.

## Done
A push to master ends green at once when its pull request's green ci run tested the identical tree on the same green
master commit, and names that run; any other push tests only what it reaches since the newest green master commit; ci
runs everything on master once a day (scripts/ci/tested-base.mjs).

## Roadmap handoff
- **Status:** done
- **Done:** master ci reuses the pull request's green run of the identical tree, tests only its reach since the newest green master commit otherwise, and runs everything once a day.
