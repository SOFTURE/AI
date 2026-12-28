---
change_id: ci-usage-runnerless-jobs-2146
---

# Research

- `getJobMinutes` (`tools/ci-usage/src/usage.ts`) returns 0 only when `startedAt` is null; otherwise it bills
  `started_at`..`completed_at` (or the run's last update), rounded up. The collector (`src/collect.ts`) narrows the jobs
  API answer with zod and keeps no runner field, so the cache cannot tell the cases apart today.
- Jobs API: `runner_name` is null (or `""`) while no runner has taken the job; a job cancelled in the queue keeps that
  value and has `steps: []`. GitHub sets `started_at` on such a job anyway (#2146: run 50997396033, every shard 73 min,
  `runner_name` null, no steps). Every job that ran, GitHub-hosted, Ubicloud or self-hosted, reports the runner's name.
- Cache: `RunCache` is `{ version: 1, runs }` and `parseRunCache` starts an empty cache for anything else, so raising
  the version to 2 makes every old entry read again (its jobs then carry the runner name). The cache only holds the
  runs of the last report's period, so this costs one cold read (known to fit the time budget since 0.1.1).
- Report: `RepositoryReport` extends `RepositoryUsage`; per-repository notes are rendered under "Notes"
  (`renderRepository`). Copy lives in `src/messages/en.ts`.
- Nothing else in the repository imports `@softure-ai/ci-usage` (only its workflow and example).
