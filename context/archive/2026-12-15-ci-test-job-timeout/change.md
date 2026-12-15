---
change_id: ci-test-job-timeout
title: "A hung CI test shard fails within minutes and names the test file it hung in (issue #1791)"
status: archived
roadmap_item: null
issue: 1791
branch: claude/project-thread-4w74zi
created: 2026-12-15
updated: 2026-12-15
archived_at: 2026-12-15
---

## Intent
A test shard that hangs fails within about 20 minutes instead of running toward GitHub's 6-hour limit, and its log
names the test file (and the test) that is still running, so the next hang can be fixed instead of re-run. Found in
the CI usage report #1789 (issue #1791).

## Context
- Run 48880194402 (push to master, 74e861c, 2026-12-11): `unit and repository tests (2/4)` ran 49 minutes; its
  `Test` step never finished and only the cancelled run stopped it. A re-run passed the shard in 7 minutes. The job
  log has expired, so the hanging file is unknown.
- The `test` job of `.github/workflows/ci.yml` has no `timeout-minutes`; neither have `static`, `workflows`,
  `build` (ci.yml) and `e2e`, `container`, `deploy-init` (e2e.yml).

## Constraints
- No test is skipped or loosened; the per-test 60 s limits stay.
- The timeouts leave room over the measured p95 of each job.

## Notes
- frame skipped: the problem and the fix are measured in the issue and the run history; no product question.
- Archived 2026-12-15: every ci.yml and e2e.yml job has a timeout, and a stalled test file is named in the log.

## Done
- `.github/workflows/ci.yml`: timeouts for `test` (20 min), `static` (15), `workflows` (5), `build` (10);
  `.github/workflows/e2e.yml`: `e2e` (30), `container` (15), `deploy-init` (15). About twice each job's longest
  successful run.
- `tests/stalled-file-reporter.ts`, registered in `vitest.config.mts`: every minute it prints `Still running after N
  min: <file> (test: <name>)` for each test file running past 5 minutes, in CI and locally.
- `tests/repo/ci-workflows.test.ts` pins a timeout on every job of both workflows;
  `tests/repo/stalled-file-reporter.test.ts` covers the reporter.
- The hung test itself is still unknown (its log expired); the next hang fails at 20 minutes and names its file.
