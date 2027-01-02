---
change_id: ci-fold-small-jobs
title: "The one-minute jobs run inside the jobs that already start"
status: archived
roadmap: ci-usage
roadmap_item: CU-4
issue: null
branch: claude/project-thread-lwjv1u
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
Actionlint and the package build run as steps of the static job of ci.yml, and the small setup jobs of ci and e2e are merged where one runner can do both, so fewer jobs each bill a whole minute.

## Context
Measured by issue #2187 (change `ci-usage-plan-2187`, the weekly `ci-usage` report and `ci-usage-check.yml`).
Item block of [`roadmap.md`](../../foundation/roadmap.md) (roadmap `ci-usage`, promoted on 2027-01-02 by issue #2190):

### CU-4: The one-minute jobs run inside the jobs that already start
- **Change ID:** `ci-fold-small-jobs`
- **Status:** ready
- **Outcome:** actionlint and the package build run as steps of the static job of ci.yml, and the small setup jobs
  of ci and e2e are merged where one runner can do both, so fewer jobs each bill a whole minute.
- **Prerequisites:** —
- **Touches (estimate):** `.github/workflows/ci.yml`, `.github/workflows/e2e.yml`, `tests/repo/ci-workflows.test.ts`.
- **Saves:** ~200 minutes a week (1,128 jobs a week bill the one-minute minimum).
- **Risk:** actionlint and the build still gate every pull request; the static job must stay within its timeout.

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
Actionlint (the pinned release over the workflows and the deploy example callers) and the build of every package run
as steps of ci.yml's `static` job, each gate running past a red one; e2e.yml builds the deploy init image and the
container recipe in one `images` job gated on `deploy`, the recipe only when the example app is reached. About 210
billed minutes a week fewer (estimate from the week before; measured at the next check, #2194).

## Roadmap handoff
- **Status:** done
- **Done:** actionlint and the build run in ci.yml's static job, and the deploy init image and the container recipe share one e2e job, about 210 billed minutes a week fewer (measured at the next check).
