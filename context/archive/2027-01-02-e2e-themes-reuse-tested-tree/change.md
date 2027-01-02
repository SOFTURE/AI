---
change_id: e2e-themes-reuse-tested-tree
title: "e2e and themes reuse the pull request's result on master"
status: archived
roadmap: ci-usage
roadmap_item: CU-2
issue: null
branch: claude/project-thread-pul44g
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
E2e.yml and themes.yml end green at once on a master push whose tree a green pull-request run already tested, with the mechanism of CU-1.

## Context
Measured by issue #2187 (change `ci-usage-plan-2187`, the weekly `ci-usage` report and `ci-usage-check.yml`).
Item block of [`roadmap.md`](../../foundation/roadmap.md) (roadmap `ci-usage`, promoted on 2027-01-02 by issue #2190):

### CU-2: e2e and themes reuse the pull request's result on master
- **Change ID:** `e2e-themes-reuse-tested-tree`
- **Status:** ready
- **Outcome:** e2e.yml and themes.yml end green at once on a master push whose tree a green pull-request run already
  tested, with the mechanism of CU-1.
- **Prerequisites:** CU-1.
- **Touches (estimate):** `.github/workflows/e2e.yml`, `.github/workflows/themes.yml`, `tests/repo/ci-workflows.test.ts`.
- **Saves:** ~450 minutes a week (master e2e 528, master themes 214).
- **Risk:** the same as CU-1; the visual baselines stay checked on every pull request.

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
A push to master ends e2e.yml and themes.yml at once when its pull request's green run of that workflow tested the
same files the workflow reads (its own path filter) on top of the same files as the newest green master commit, and
names that run; the roadmap sync's `context/` commits between merges no longer stop it (scripts/ci/tested-base.mjs).

## Roadmap handoff
- **Status:** done
- **Done:** e2e.yml and themes.yml reuse the pull request's green run on master when it tested the same files the workflow reads, with CU-1's mechanism.
