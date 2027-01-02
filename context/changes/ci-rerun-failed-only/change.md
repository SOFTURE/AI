---
change_id: ci-rerun-failed-only
title: "A red run is rerun job by job, and the flaky tests are fixed"
status: new
roadmap: ci-usage
roadmap_item: CU-5
issue: null
branch: null
created: 2027-01-02
updated: 2027-01-02
---

## Intent
The tests and film jobs that needed reruns in the measured weeks are found and fixed, and the agents' rule to rerun only the failed jobs is checked where reruns are started.

## Context
Measured by issue #2187 (change `ci-usage-plan-2187`, the weekly `ci-usage` report and `ci-usage-check.yml`).
Item block of [`roadmap.md`](../../foundation/roadmap.md) (roadmap `ci-usage`, promoted on 2027-01-02 by issue #2190):

### CU-5: A red run is rerun job by job, and the flaky tests are fixed
- **Change ID:** `ci-rerun-failed-only`
- **Status:** ready
- **Outcome:** the tests and film jobs that needed reruns in the measured weeks are found and fixed, and the agents'
  rule to rerun only the failed jobs is checked where reruns are started.
- **Prerequisites:** —
- **Touches (estimate):** the failing tests (found from the runs with `run_attempt > 1`), agent instructions.
- **Saves:** ~300 minutes a week (408 minutes were second attempts; 8 ci runs reran every job).
- **Risk:** a failing test is never skipped, quarantined or loosened to get green.

## Constraints
- Nothing that runs before a merge, the release gate on master's ci, the deploy checks or security coverage is lost.
- No test is skipped, quarantined or loosened to save minutes.
- Record the minutes a week of the touched workflows before and after in `plan.md` → `## Progress`.

## Notes
- Taken from the backlog of the queued roadmap `ci-usage` when the owner started it (issue #2190, 2027-01-02).
- Baseline correction (issue #2191, PR #2193): four `ci` reruns carried 396 minutes of jobs copied from the earlier
  attempt, so the measured week is about 7,302 minutes, not 7,698. Compare before and after with the corrected
  `ci-usage` report.
