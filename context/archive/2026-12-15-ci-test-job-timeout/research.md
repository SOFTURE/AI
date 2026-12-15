# Research: ci-test-job-timeout

## Findings
- `vitest.config.mts` already sets `testTimeout` and `hookTimeout` to 60 s. A hang that outlives them is not an
  awaited test or hook that never settles: it is a worker blocked synchronously (a `spawnSync`/`execSync` with no
  timeout, a busy loop), a test module stuck while importing, or a worker that never reports back. Vitest's own
  timeouts cannot name the file then, and its default reporter prints a file only once it finishes.
- Vitest 5.1.2 reporter API (main process): `onTestModuleQueued` (the file is sent to a worker),
  `onTestModuleEnd`, `onTestCaseReady`, `onTestCaseResult`, `onTestRunEnd`. A reporter in the main process keeps
  its own event loop while a worker hangs, so a timer there can print what is still running.
- Job durations of the last 40 successful runs (Actions API, 2026-12-15), p95 / max in minutes:
  ci.yml `unit and repository tests` 8.3 / 9.6, `typecheck + lint + language` 3.5 / 4.0, `build packages` 1.0 /
  1.1, `actionlint` 0.2 / 0.3; e2e.yml `example app e2e` 4.8 / 15.8, `example app container` 2.5 / 2.5,
  `deploy init image` 2.5 / 2.7. Jobs that already have a limit use 5 to 45 minutes.
- `tests/repo/ci-workflows.test.ts` already pins "every job has a timeout" for `release.yml`.

## Options
1. Job timeouts on every ci.yml and e2e.yml job, plus a main-process reporter that prints, every minute, each test
   file (and its current test) running longer than 5 minutes (chosen: bounds the cost and names the file even when
   the job is then killed).
2. `--reporter=verbose`: prints tests as they finish, so a hang shows only by absence; finding the file means
   diffing the shard's file list against the log.
3. Lower `testTimeout`: does not fire on a synchronously blocked worker, which is the likely cause.
