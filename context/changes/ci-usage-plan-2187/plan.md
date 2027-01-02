# Plan: ci-usage-plan-2187

## Approach
- `scripts/ci/ci-usage-check.mjs`: pure rules (`readUsageReport`, `readLimits`, `findUsageFindings`,
  `formatCheckSummary`) and a small entry that reads the report file, writes the summary to `GITHUB_STEP_SUMMARY`,
  the finding text to a file and `finding=true|false` to `GITHUB_OUTPUT`. Node built-ins only, runs on the Node the
  runner already has.
- `.github/workflows/ci-usage-check.yml`: Tuesdays 07:30 UTC (the day after `ci-usage-self.yml` publishes; its Monday 06:30 cron starts 7 to 10 hours late) and
  `workflow_dispatch` (input `max-minutes`); one job on `ubuntu-slim`, `timeout-minutes: 5`, sparse checkout of
  `scripts/ci`, downloads the `ci-usage-report` artifact of the latest successful `ci-usage-self.yml` run with `gh`,
  runs the check, and on a finding opens or comments the one open issue labelled `ci-usage-finding`.
- `tests/repo/ci-usage-check.test.ts`: the rules (under and over the limit, Ubicloud minutes, partial, missing and
  stale report, bad JSON, limits from the environment) and the workflow's shape (schedule + dispatch only, the
  smallest runner, a timeout, least permissions, no npm install).
- Queued roadmap `ci-usage`: `context/foundation/roadmaps/roadmap-ci-usage.md` (status waiting, trigger: the owner's
  word), `context/backlog/roadmap-ci-usage/README.md` and one `change.md` (status backlog) per item; the index line in
  `context/foundation/roadmaps/README.md` and `context/backlog/README.md`.

## Decisions (auto)
- D1-D3 in `change.md`.
- D4 Limits: `MAX_MINUTES` (default 9,000), `MAX_UBICLOUD_MINUTES` (default 0), `MAX_REPORT_AGE_DAYS` (default 3).
  A partial report is a finding only when its counted minutes are already above the limit; otherwise it is a note.
- D5 Roadmap prefix `CU-`, slug `ci-usage` (the items wait for the owner's word, the issue's own name).

## Phase 1: the check
- Red: the new test fails before the script exists.
- Done when: the new repository test, typecheck, ESLint, the language gate and actionlint on the new workflow pass.

## Phase 2: the queued roadmap
- Done when: `tests/repo/roadmap-contract.test.ts`, the Markdown link test and `softure-skills doctor` pass.

## Risks and rollback
- The check reads a report another workflow writes: a missing or stale artifact is itself a finding, never a silent
  pass. Rollback: delete the workflow and the script; nothing else depends on them.
- `ubuntu-slim` is a 1-vCPU container runner (GA 2026-01-22) with Node 24, `gh` and `jq` installed.

## Progress
- [x] Phase 1: `scripts/ci/ci-usage-check.mjs`, `.github/workflows/ci-usage-check.yml`, 16 tests in
  `tests/repo/ci-usage-check.test.ts` (within and above the limit, a report over another period, Ubicloud minutes,
  partial, stale and missing report, limits from the environment, the summary, the workflow's shape). Real report
  (session run of `@softure-ai/ci-usage` 0.2.0, 7,698 minutes): `finding=false` with the default limit,
  `MAX_MINUTES=5000` gives the finding and its warning, a missing file gives "No usable CI usage report". actionlint
  1.7.12 clean. `ci-usage-self.yml`'s scheduled runs started 13:35-17:04 UTC in the last week (cron 06:30), so the
  check runs on Tuesdays. The artifact download could not be tried from the session (its storage host is outside the
  session's network); the workflow's first run shows it.
- [x] Phase 2: `context/foundation/roadmaps/roadmap-ci-usage.md` (CU-1 to CU-5, status waiting),
  `context/backlog/roadmap-ci-usage/` (README and five entries, status backlog), index lines in
  `context/foundation/roadmaps/README.md` and `context/backlog/README.md`. `softure-skills doctor`: contract OK
  (`state-stale` note: the roadmap-sync workflow writes `state.json` on master).
