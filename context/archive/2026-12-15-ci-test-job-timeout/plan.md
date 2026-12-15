# Plan: ci-test-job-timeout

## Approach
Every job of `ci.yml` and `e2e.yml` gets a `timeout-minutes` (the test shards 20). A Vitest reporter,
`tests/stalled-file-reporter.ts`, registered in `vitest.config.mts` beside the default one, tracks the files sent
to workers and their current test, and every minute prints `Still running after N min: <file> (test: <name>)` for
each file running longer than 5 minutes. A repository test pins the timeouts; a unit test drives the reporter with a
fake clock.

## Decisions (auto)
- D1 Timeouts: test 20, static 15, workflows 5, build 10 (ci.yml); e2e 30, container 15, deploy-init 15 (e2e.yml).
  About twice the measured maximum, at least 5.
- D2 The other jobs of e2e.yml are in scope: the same unbounded-hang cost, one line each.
- D3 The reporter runs everywhere (CI, pre-push, local): it prints nothing unless a file runs past 5 minutes, and a
  local hang deserves the same name. Its timer is `unref`ed and stopped at the end of the run.
- D4 Threshold 5 minutes: the slowest file today takes well under one minute of a shard's 4 to 9.

## Phase 1: job timeouts (test-first)
- Files: `tests/repo/ci-workflows.test.ts`, `.github/workflows/ci.yml`, `.github/workflows/e2e.yml`.
- Done when: a test "gives every job a timeout" for ci.yml and e2e.yml fails before and passes after.

## Phase 2: stalled-file reporter (test-first)
- Files: `tests/stalled-file-reporter.ts`, `tests/repo/stalled-file-reporter.test.ts`, `vitest.config.mts`.
- Done when: the unit test (fake clock, fake modules) shows a file reported after 5 minutes with its current test,
  nothing for finished or young files, and the timer cleared at run end; the config registers it.

## Verification
- `npx vitest run tests/repo/ci-workflows.test.ts tests/repo/stalled-file-reporter.test.ts`; a manual run of a
  throwaway test that blocks for longer than a lowered threshold prints its file; typecheck, lint; actionlint in CI.

## Progress
- [x] Phase 1: job timeouts (6180c6b); the new test failed before the workflow change (2 failed, 37 passed: ci.yml and
  e2e.yml) and passes after (39/39, `npx vitest run tests/repo/ci-workflows.test.ts`).
- [x] Phase 2: stalled-file reporter (3e27893); 5/5 unit tests with a fake clock
  (`npx vitest run tests/repo/stalled-file-reporter.test.ts`). Manual probe: a throwaway test blocking its worker with
  `spawnSync("sleep", ["8"])`, run with a 2 s threshold, printed `Still running after 0 min:
  tests/repo/zz-stall-probe.test.ts (no test reported)` three times; the blocked worker could not report its test, so
  the line says so instead of "no test running". Typecheck and ESLint green.
