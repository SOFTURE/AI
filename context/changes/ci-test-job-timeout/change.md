---
change_id: ci-test-job-timeout
title: "A hung CI test shard fails within minutes and names the test file it hung in (issue #1791)"
status: open
roadmap_item: null
issue: 1791
branch: claude/project-thread-4w74zi
created: 2026-12-15
updated: 2026-12-15
---

## Intent
A test shard that hangs fails within about 20 minutes instead of running toward GitHub's 6-hour limit, and its log
names the test file (and the test) that is still running, so the next hang can be fixed instead of re-run. Found in
the CI usage report #1789 (issue #1791, labels `ci-usage` context).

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
