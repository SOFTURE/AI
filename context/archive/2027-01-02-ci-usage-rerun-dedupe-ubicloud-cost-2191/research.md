# Research: ci-usage-rerun-dedupe-ubicloud-cost-2191

## 1. Reruns: what the jobs API returns
Checked on SOFTURE/AI run 48880194402 (ci, attempt 2 after "Re-run failed jobs" of one shard):
- `GET /runs/{id}/jobs?filter=all` returns 24 jobs: 12 of attempt 1 and 12 of attempt 2.
- Eleven attempt-2 jobs were not run again: each has a **new job id** but the same `runner_name`, `started_at` and
  `completed_at` as its attempt-1 job (e.g. 150319402921 and 150358747243, both `GitHub Actions 1000059452`,
  21:32:19 to 21:35:11). Only the failed shard has a new runner and new times.
- So the job id alone does not tell a copy: the copy is a new id for the same execution. The identity of an
  execution is (runner name, start, end); a job with no runner costs nothing anyway and keeps its id as key.
- `filter=latest` would drop the failed first attempt, which did run and is billed: not an option.
- The run cache (`<run id>:<attempt>`) keeps only the latest attempt of a run, so duplicates sit within one run's list;
  a cache written by 0.2.0 holds them too, so the dedupe belongs where jobs are summed (`summarizeUsage`), which
  fixes cached runs without a new cache version.

## 2. Ubicloud billing
- Ubicloud's public API (`https://api.ubicloud.com`, bearer personal access token; openapi.yml in ubicloud/ubicloud)
  has `GET /project/{project_id}/billing/invoice/current`: status, begin_time, end_time, subtotal, discount, credit,
  tax, total, projected_total and `items[]` { resource_type, resource_family, amount, duration, cost, resource_name }.
  Runner minutes are items with `resource_type: "GitHubRunnerMinutes"`, `resource_family` such as `standard-2`,
  `amount` = minutes, one record per day ("Daily Usage YYYY-MM-DD (...)").
- How Ubicloud counts (prog/github/github_runner_nexus.rb `update_billing_record`): from max(runner ready, job
  started) to the moment the runner is destroyed after the job, rounded up per runner. So each job is billed for its
  run time plus the teardown after `completed_at`; that is the gap in the issue.
- Calibration from the issue: 1,101 job minutes vs 1,288 billed (1.61 / 0.00125): +187 min (+17%); month: ~3,400 vs
  ~4,016 (+18%). With jobs of a few minutes that is roughly 40-50 s per job. 30 s per job stays below both, so the
  estimate is a lower bound.

## 3. Month to date
- The report period is the last N days; the credit is monthly. Without the invoice, the month's jobs of
  [month start, period start) have to be read too, only for repositories that ran on Ubicloud; the run cache makes a
  daily report cheap after the first.
