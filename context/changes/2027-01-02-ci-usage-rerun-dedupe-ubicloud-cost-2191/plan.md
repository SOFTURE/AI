# Plan: ci-usage-rerun-dedupe-ubicloud-cost-2191

## Approach
- `usage.ts`: `dedupeJobs(jobs)` keeps one job per execution: by id, and for a job with a runner by
  (runner name, start, end), earliest attempt first. `summarizeUsage` sums the deduplicated list (so cached runs are
  fixed too); `jobs` counts executions.
- `usage.ts`: Ubicloud minutes per job = ceil((end - start + overhead seconds) / 60); overhead is a price option
  (`ubicloudOverheadSeconds`, default 30, 0 turns it off). GitHub-hosted minutes unchanged.
- `ubicloud.ts`: `getUbicloudInvoice({ token, projectId, fetch })` reads the current invoice; zod at the boundary;
  result value `{ from, to, runnerMinutes, runnerUsd, subtotal, credit, total, projectedTotal }` or `{ error }`.
- `report.ts`: report-level `ubicloudMonth { source: "invoice" | "estimate", from, to, minutes, usd, credit,
  creditLeft, partial }` (null when nothing ran on Ubicloud and no invoice was read), rendered as a "Ubicloud this
  month" section; a note when the Ubicloud cost is an estimate (lower bound, how to read the invoice).
- `cli/command.ts`: `--ubicloud-project`, `UBICLOUD_TOKEN`, `--ubicloud-credit` (default 2.50),
  `--ubicloud-overhead-seconds` (default 30). Without the invoice, repositories with Ubicloud minutes are read back to
  the month start (same cache, same deadline) for the estimate.
- Workflow `.github/workflows/ci-usage.yml` and `examples/ci-usage.yml`: inputs `ubicloud-project`, `ubicloud-credit`,
  `ubicloud-overhead-seconds`, secret `UBICLOUD_TOKEN`; `cli-version` 0.3.0. README and CHANGELOG.

## Decisions (auto)
- D1 Execution identity (runner, start, end), not the job id alone: the research shows copies carry new ids.
  Recorded in the issue's spirit ("count each job once").
- D2 Overhead as seconds inside the per-job rounding (the way Ubicloud rounds), default 30 s: below the issue's
  measured ~45 s, so a lower bound.
- D3 Month estimate only for repositories with Ubicloud minutes in the period, to spare the request budget.
- D4 Minor 0.3.0: new inputs and fields; no package depends on ci-usage.

## Phase 1: rerun dedupe (red first)
- Red: a `summarizeUsage` test with an attempt-2 copy (new id, same runner and times) counts it twice on 0.2.0.
- Done when: usage tests green.

## Phase 2: Ubicloud cost and month
- Tests: overhead rounding; invoice parse and errors (fake fetch); month estimate and invoice in the report and the
  Markdown; CLI reads the month back and the invoice.
- Done when: ci-usage tests, typecheck, lint (incl. language gate), build green.

## Risks and rollback
- Two distinct jobs on the same runner with the same second-precision start and end: impossible (a runner takes one
  job). Rollback: revert the PR; the cache format is unchanged.

## Progress
