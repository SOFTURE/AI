---
change_id: ci-usage-runnerless-jobs-2146
status: archived
---

# Plan: bill no minutes for a job that never got a runner

Input: change.md, research.md. Complexity: low (one rule, one cache field, one note).

## Phase 1: runner name, billing rule, cache, report note

Files: `src/usage.ts`, `src/collect.ts`, `src/report.ts`, `src/messages/en.ts`, tests, README, CHANGELOG.

- `JobRecord.runnerName: string | null`, filled from the API's `runner_name` (`""` kept as is).
- `hasRunner(job)`: `runnerName` is a non-empty string. `getJobMinutes` returns 0 when the job has no runner.
- `RepositoryUsage.queuedJobs: { count, minutes }`: jobs that started without a runner and the queue minutes they
  would have been billed before; not part of `minutes`, `usd` or the longest jobs.
- `RunCache.version: 2`; a version-1 cache parses as empty, so old entries are read again.
- Report: a note under "Notes" when `queuedJobs.count > 0` (`{count} jobs were cancelled in the queue before a
  runner took them; their {minutes} minutes of waiting are not billed and not counted.`). README JSON shape updated.
- Tests: `getJobMinutes` is 0 for a cancelled queued job with `runnerName: null` and with `""`; the summary counts
  them in `queuedJobs` and leaves them out of minutes and longest jobs; the collector keeps `runner_name`; a version-1
  cache is read as empty; the Markdown shows the note.
- Evidence: `npx vitest run tools/ci-usage`, typecheck, lint.

## Phase 2: version 0.2.0

- `package.json` 0.2.0 (minor: `JobRecord` gains a required field), workflow default `cli-version` 0.2.0, CHANGELOG
  heading. Released after the merge by dispatching `auto-release.yml` with `packages=ci-usage`.

## Decisions (auto)

- The runner name alone decides (not `steps`): every job that ran reports its runner, and the issue's done criteria
  name it. Steps are not stored.
- Cache version bump instead of treating old entries as billable: correctness over one cold read.

## Progress

- [x] Phase 1 (bc935a7): runner name, billing rule, cache v2, report note; `npx vitest run tools/ci-usage` 93 passed, `tests/repo` green, typecheck, eslint and language gate clean.
- [x] Phase 2 (bc935a7): version 0.2.0, workflow default `cli-version` 0.2.0, lockfile, CHANGELOG.
