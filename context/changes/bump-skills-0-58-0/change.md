---
change_id: bump-skills-0-58-0
title: "Bump @softure-ai/skills to 0.58.0"
status: active
roadmap_item: null
issue: 2184
branch: claude/project-thread-zvj15m
created: 2027-01-02
updated: 2027-01-02
---

## Intent
The repository follows `@softure-ai/skills` 0.58.0 (from 0.57.0) and `npx --no softure-skills doctor` reports no
problem in `context/`. Owner word: cockpit issue #2184.

## Context
Steps from `routines/package-updates.md`. 0.58.0 reads a bare `done_code` in a `## Roadmap handoff` as
`done_code (waiting: release)` and rejects any other status value (doctor check `archive-handoff-status`), and
removes a queued roadmap left with no item and no open owner entry (doctor check `queued-roadmap-empty`, repaired by
`doctor --fix --write`).

## Constraints
- No release, no tag, no deploy.
- `worktree.cloudState: "action"`: the branch does not commit `context/state.json`; roadmap-sync writes it after the
  merge.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
