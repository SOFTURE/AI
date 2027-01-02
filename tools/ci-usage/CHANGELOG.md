# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/ci-usage` or the reusable
`ci-usage.yml` workflow. When an app has run a version in production, the version gets a line
`verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md), "Definition of done").

## 0.3.0

- A rerun counts each job once (#2191). After "Re-run failed jobs" GitHub lists every job of the earlier attempt again
  under the new one, with a new job id but the earlier runner, start and end; 0.2.0 counted those again (about 7% of
  one adopting app's week). `summarizeUsage` now keeps one job per execution (same run, runner, start and end, or the
  same id), earliest attempt first; `dedupeJobs` is exported. This also fixes runs already in a 0.2.0 cache.
- Ubicloud minutes include the runner's teardown (#2191). Ubicloud bills a runner from the job's start until the runner
  is destroyed, about 17% above the jobs' own times in one app. Each Ubicloud job is now billed
  `ceil((run time + 30 s) / 60)` minutes; `ubicloud-overhead-seconds` (CLI `--ubicloud-overhead-seconds`) changes the
  30 s, 0 turns it off. The report says the estimate is a lower bound.
- The Ubicloud month to date against the monthly credit (#2191): a "Ubicloud this month" section and
  `ubicloudMonth { source, from, to, minutes, usd, credit, creditLeft, overCredit, partial, invoice }` in the JSON.
  With `ubicloud-project` and the secret `UBICLOUD_TOKEN` (a Ubicloud personal access token) it is what Ubicloud's
  invoice API bills so far (`source: "invoice"`); without them it is estimated from the jobs since the month's first
  day, read back for the repositories that ran on Ubicloud (`source: "estimate"`). `ubicloud-credit` sets the credit
  (default 2.50 USD). `prices.ubicloudOverheadSeconds` is new in the JSON; `schemaVersion` stays 1.
- The example caller passes `UBICLOUD_TOKEN`; `cli-version` defaults to 0.3.0.

## 0.2.0

- A job cancelled in the queue before a runner took it costs 0 minutes (#2146). GitHub gives such a job a start and an
  end time but no runner and no steps, and does not bill it; the report counted its whole wait, which in one week
  added 19% to the minutes and most of the macOS estimate. Each repository now carries `queuedJobs { count, minutes }`
  in the JSON and a line under "Notes" with the count and the minutes of waiting, so a long queue still shows.
- `JobRecord` gains `runnerName` (null or empty when no runner took the job); `hasRunner` is exported. The run cache
  is version 2: a cache written by 0.1.x is dropped and its runs are read again, once.

## 0.1.4

- The `softure-ci-usage` bin is a self-contained bundle (#2041): it runs exactly the code of its version, built from
  this repository's lockfile, and loads none of the dependencies npm resolves at install time.
- `ci-usage.yml` installs the CLI with `--ignore-scripts`, since the `report` job's token can write issues. A caller
  needs no change; a caller that pins an older `cli-version` gets the flag too, and the bundle with 0.1.4.

## 0.1.3

- `publish --close` (the workflow input `close-issue`, default `false`) keeps the report's issue closed: the issue is
  found open or closed by its label and marker, updated and commented as before, and closed as completed after
  every run (a new issue is closed after its first comment). A repository that has acted on its report no longer
  keeps an open issue in its queue, and the report is still read through the label `ci-usage`.

## 0.1.2

- GitHub's dynamic workflows (CodeQL default setup, Dependabot updates, Copilot, Pages) are reported under one
  stable name from their path (#1369), not under the title of whichever run came first ("PR #1240"). Other
  `dynamic/...` workflows are named by their path. The cached runs need no rebuild: the name is set when the report
  is built. `getWorkflowName` is exported.

## 0.1.1

- A busy repository's report ends inside the job time (#1366): the jobs of eight runs are read at a time, and
  `--max-minutes` (the workflow input `max-minutes`, default 10, below the 15-minute job timeout) stops reading and
  marks the repository partial ("stopped at the time budget"), so the artifact, the issue and the run cache are saved
  and the next run goes further. 0.1.0 was cancelled at the timeout on a cold cache with nothing published.
- The first version published through the npm trusted publisher (OIDC) with provenance; the reusable workflow
  installs 0.1.1 by default (`cli-version`).

## 0.1.0

- First version (#1360). `softure-ci-usage report` reads the finished workflow runs of a period through the Actions
  API (one UTC day at a time, split into hours past GitHub's 1,000-run cap) and writes `ci-usage.json`
  (`schemaVersion: 1`) and `ci-usage.md`: billable minutes (each job rounded up to a whole minute, reruns included)
  and estimated USD per repository, workflow and job, split into GitHub-hosted, Ubicloud and other self-hosted
  runners, with the heaviest and the longest jobs.
- Prices: GitHub's standard runner SKUs and Ubicloud's standard and premium sizes, built in with their source and
  the day they were checked; `--prices` adds or overrides prices by runner label.
- `--billing org:<name>|user:<name>` adds what GitHub billed per repository and SKU from the billing usage API.
- A request budget (`--reserve`) and a cache of finished runs (`--cache`): a busy repository ends in a partial
  report, never a failed or sleeping job.
- `softure-ci-usage publish` keeps one issue labelled `ci-usage` up to date and comments each run's totals.
- The reusable workflow `.github/workflows/ci-usage.yml` and the example caller `examples/ci-usage.yml` (weekly
  schedule and `workflow_dispatch`).
