# Research: ci-usage-plan-2187

## Sources
- `@softure-ai/ci-usage` 0.2.0 built from `tools/ci-usage`, run in the session against SOFTURE/AI
  (`report --days 7` and `report --from 2027-01-01`, 2027-01-02 07:14 UTC, status complete, 770 API requests).
- The runs list (`actions/runs?created>=2026-12-26T07:11Z`, 758 runs) for each run's event and actor, joined with the
  report's run cache by run id.
- The triggers, `concurrency` and `paths` filters of every workflow in `.github/workflows/`.

## Report: last 7 days (2026-12-26 07:11 to 2027-01-02 07:11 UTC)

7,698 billable minutes (each job rounded up to a whole minute, reruns included), 756 runs, 3,131 jobs, all on
GitHub-hosted `ubuntu-latest` (macOS 65 min). Ubicloud: 0 minutes. SOFTURE/AI is public, so standard GitHub runners
cost nothing: the list-price estimate of 49.83 USD measures weight, not an invoice.

| Workflow | Runs | Minutes | Share |
| --- | --- | --- | --- |
| ci | 108 | 4,429 | 57.5 % |
| e2e | 106 | 1,147 | 14.9 % |
| CodeQL (default setup) | 113 | 773 | 10.0 % |
| release | 90 | 459 | 6.0 % |
| themes | 88 | 456 | 5.9 % |
| e2e-deploy | 10 | 120 | 1.6 % |
| doctor | 109 | 109 | 1.4 % |
| macos | 15 | 65 | 0.8 % |
| roadmap-sync, auto-release, ci-usage-self, security-alerts, Dependabot | 117 | 140 | 1.8 % |

By trigger (minutes, runs):

| Workflow | push to master | pull request | other |
| --- | --- | --- | --- |
| ci | 2,456 (51, 48 min a run) | 1,973 (57, 35 min a run) | — |
| e2e | 528 (50) | 619 (56) | — |
| themes | 214 (42) | 242 (46) | — |
| CodeQL | 750 on push and PR (110, dynamic) | | 23 (bots) |
| release | — | 104 (52, dry run) | 355 (38 tag releases through `auto-release` dispatch) |

Top jobs: the four test shards of ci (2,883 min, p50 6-8 min, p95 8-12), CodeQL JavaScript/TypeScript (531),
typecheck + lint (454), release validate and pack (345), the e2e example app jobs (779 together), the two
marketing-kit film jobs (590), theme-notion visual regression (282).

Since 2027-01-01 00:00 UTC (1.3 days): 847 minutes, 100 runs, the same shape (ci 499, e2e 116, CodeQL 101,
themes 50, release 48).

## What eats the minutes and why
1. **Every merge is tested twice.** A pull request runs ci, e2e and themes on its merge commit; the push of the merge
   to master runs them again, and on master ci runs every area and the whole suite (48 min a run against 35 on a pull
   request). Master pushes are 3,198 minutes a week (42 %). Master runs must stay: release skips its gates only when
   master's ci is green on the tagged commit (PR #1461).
2. **CodeQL default setup** analyses three languages on every push and pull request: 773 minutes, 10 %. Its
   settings live in the repository settings, not in a file.
3. **One-minute jobs.** 1,128 jobs a week bill the minimum minute (changed areas, actionlint, build, doctor, release
   publish steps): the rounding alone is about 1,100 minutes.
4. **Whole-run reruns.** 408 minutes a week are second attempts, and 8 of them reran every job of a ci run, not only
   the failed one; the failures were in test shards and film jobs.
5. What is already fine: every pull request workflow has `concurrency` with cancel (614 superseded jobs were
   cancelled in the queue, 112 waiting minutes that are not billed); e2e skips documents-only changes; themes and
   e2e-deploy run only for their paths; release skips its gates when master's ci is green; the npm and Playwright
   caches are in place; macOS runs only for shell scripts and workflows. Schedules are cheap (security-alerts
   hourly: 25 min a week; ci-usage-self daily: 25).
6. No job runs on a larger runner than `ubuntu-latest`; no Ubicloud runner is used here, so SOFTURE/AI adds nothing
   to the Ubicloud bill that triggered the issue.

## Savings potential
About 2,650 minutes a week (34 %) without losing a test before the merge, the deploy or security coverage: see the
queued roadmap `ci-usage` (CU-1 to CU-5). Estimate after it: about 5,050 minutes a week at today's volume.

## Existing mechanism
`@softure-ai/skills` (node_modules/@softure-ai/skills) has no CI usage mechanism. `ci-usage-self.yml` already
measures weekly and on demand; what it lacks is a limit that turns a bad week into a finding.
