---
change_id: ci-rerun-failed-only
title: "A red run is rerun job by job, and the flaky tests are fixed"
status: archived
roadmap: ci-usage
roadmap_item: CU-5
issue: null
branch: claude/project-thread-8d2ol4
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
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
- `frame` skipped: the measurement settles the question the item asks.
- Refuted assumption: the ~300 minutes a week of the roadmap came from the 408 rerun minutes of #2187, 396 of which
  were copies that #2191 fixed. The real reruns of that week were 16 minutes, all from external outages (no macOS
  runner, Galaxy HTTP 503), none from a flaky test, and every one was "Re-run failed jobs" (`research.md`).

## Done
- Measured: reruns cost about 16 minutes a week (not ~300); no test needed a rerun, and every rerun already reran
  only the failed jobs. No code changed; the CU-5 saving is about 0.

## Roadmap handoff
- **Status:** done
- **Done:** measured reruns at about 16 min/week (408 in #2187 were 396 min of copies, #2191); no flaky test, every rerun already failed-jobs-only; saving about 0, premise refuted.
