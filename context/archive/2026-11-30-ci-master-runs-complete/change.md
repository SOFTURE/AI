---
change_id: ci-master-runs-complete
title: "Every master push run of ci.yml finishes, so a tag release can skip its repeated gates (issue #1560)"
status: archived
roadmap_item: null
issue: 1560
branch: claude/project-thread-wkp4f4
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
A tag release skips typecheck, lint and the full suite whenever its commit was pushed to master, instead of
falling back to them for 25 to 30 minutes when a quick second merge cancelled that commit's `ci.yml` run. Found in
the CI usage report of the week to 2026-11-30 (issue #1560, label `ci-usage`).

## Context
- Report #1560 (2026-11-23 to 2026-11-30): the seven longest single jobs are all `release / validate and pack`,
  22 to 30 minutes each.
- Since #1461 (2026-11-25) a tag release skips its gates only when the tagged commit has a successful `ci.yml` push
  run on master. Of 30 tag releases since then, 5 still ran the gates (142 of 275 release minutes). Four of them
  (seo 0.2.4, auth 0.2.25, mcp-access 0.7.11, security 0.2.13) were tagged on commits whose master run was
  `cancelled`: `ci.yml` folds every master push into one concurrency group with `cancel-in-progress: true`, so the
  next merge cancels the previous one. The fifth (marketing-kit 0.46.0) met a failed run (a flaky test, filed as
  #1561).

## Constraints
- Pull request runs keep folding together and cancelling the superseded one.
- A release still runs its gates when no successful master run exists (no change to `release.yml`).

## Notes
- frame skipped: the cause and the fix are measured in the report and the run history; no product question.
- Archived 2026-11-30: every push to master gets its own `ci.yml` concurrency group, so no master run is cancelled.

## Done
- `.github/workflows/ci.yml`: a push gets the concurrency group `ci-master-<sha>`; pull request and manual runs keep
  `ci-<pr number or ref>` and still cancel their superseded run.
- `tests/repo/ci-workflows.test.ts`: pins the group expression (failed before the change).
- Expected effect: a tag release on a pushed master commit skips its gates (about 5 minutes instead of 25 to 30);
  the 4 of 30 releases this week that met a cancelled master run would have skipped them.
