---
change_id: bump-skills-0-59-0
title: "Bump @softure-ai/skills to 0.59.0"
status: active
roadmap_item: null
issue: 2192
branch: claude/project-thread-c96xbs
created: 2027-01-02
updated: 2027-01-02
---

## Intent
The repository follows `@softure-ai/skills` 0.59.0 (from 0.58.0), runs its weekly CI usage report with a monthly
threshold that fits this account, and the queued roadmap carries its CI estimate. Owner word: cockpit issue #2192.

## Context
Steps from `routines/package-updates.md` and the issue. 0.59.0 adds `softure-skills ci-usage` (weekly report, issue
above `ciUsage.monthMinutes`), `softure-skills ci-estimate` (`ci_estimate` in a roadmap's frontmatter, `CI estimate`
per item) and the doctor notes `ci-usage-missing` and `roadmap-ci-estimate-missing`.

## Constraints
- No release, no tag, no deploy.
- `worktree.cloudState: "action"`: the branch does not commit `context/state.json`; roadmap-sync writes it after the
  merge.
- The existing `ci-usage.yml` (reusable workflow of `@softure-ai/ci-usage`), `ci-usage-self.yml` and
  `ci-usage-check.yml` stay as they are.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
