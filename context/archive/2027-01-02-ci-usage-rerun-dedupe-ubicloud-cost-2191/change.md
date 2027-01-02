---
change_id: ci-usage-rerun-dedupe-ubicloud-cost-2191
title: "ci-usage: a rerun counts each job once, the Ubicloud cost follows the bill, and the month is set against the credit (issue #2191)"
status: archived
roadmap_item: null
issue: 2191
branch: claude/project-thread-3xevlo
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
`@softure-ai/ci-usage` 0.2.0 over-counts reruns and under-counts Ubicloud. After "Re-run failed jobs", GitHub lists
under the new attempt every job it did not run again, with the old runner and times; the report counts those a second
time (about 7% of one adopting app's week). And Ubicloud bills the runner's life, not the job's `started_at` to
`completed_at`: the report came out about 17% below the Ubicloud console. After this change each job execution is
counted once, the Ubicloud cost comes from Ubicloud's invoice API when the caller gives a project and a token (else
from a calibrated per-job overhead, marked as a lower-bound estimate), and the report shows the month-to-date
Ubicloud cost against the monthly credit (2.50 USD by default). Closes #2191.

## Context
- Cockpit issue #2191 (owner word: fix and release the package).
- Measured in an adopting app (issue): job time 1,101 min today = 1.38 USD vs console 1.61 USD; month-to-date
  ~3,400 min = ~4.25 USD vs alert 5.02 USD.

## Constraints
- JSON `schemaVersion` 1 stays readable: fields are only added.
- No new dependency. The Ubicloud token is a secret: never logged, never in the report.

## Notes
- `frame` skipped: the issue states both problems, the measurements and the scope.

## Done
- Each job execution counts once after a rerun (same run, runner, start and end, or the same id). On SOFTURE/AI's
  #2187 week this removes 396 minutes of copies (7,698 to about 7,302 min/week).
- Ubicloud jobs carry 30 s of runner teardown before rounding (lower bound); with `ubicloud-project` and
  `UBICLOUD_TOKEN` the month comes from Ubicloud's invoice API; the report sets the month to date against the
  2.50 USD credit.
- Release: `@softure-ai/ci-usage` 0.3.0 (minor, bumped in this change) after the merge.
