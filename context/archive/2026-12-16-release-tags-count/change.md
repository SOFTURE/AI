---
change_id: release-tags-count
title: "Release tag test counts public packages from the workspaces (master red after #1801 and #1803)"
status: archived
roadmap_item: null
branch: claude/project-thread-lzso6y
created: 2026-12-16
updated: 2026-12-16
archived_at: 2026-12-16
---

## Intent
master is green again after two pull requests that each added a package: `tests/repo/release-tags.test.ts` held a
fixed count (40), both raised it from 39, and master has 41 public packages
(https://github.com/SOFTURE/AI/actions/runs/49806522243, merge c32fe65).

## Notes
- research and frame skipped: the CI log names the assertion (expected 41 to be 40) and its cause.

## Done
- The test plans every public package read from the workspaces (non-private) and keeps a floor of 40, so parallel
  package pull requests no longer collide on one number.
