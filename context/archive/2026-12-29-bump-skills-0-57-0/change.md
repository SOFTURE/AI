---
change_id: bump-skills-0-57-0
title: "Bump @softure-ai/skills to 0.57.0"
status: archived
roadmap_item: null
issue: 2148
branch: claude/project-thread-mah74a
created: 2026-12-29
updated: 2026-12-29
archived_at: 2026-12-29
---

## Intent
The repository follows `@softure-ai/skills` 0.57.0 (from 0.56.0) and `npx --no softure-skills doctor` reports no
problem in `context/`. Owner word: cockpit issue #2148.

## Context
Steps from `routines/package-updates.md`. 0.57.0 settles an owner entry carried to a queued roadmap (an entry with
`origin:`) at its origin, and adds the doctor check `queued-roadmap-settled-entry`, which `doctor --fix --write`
repairs; what it cannot repair is settled by hand in the bump pull request, else `doctor --baseline`.

## Constraints
- No release, no tag, no deploy.
- `worktree.cloudState: "action"`: the branch does not commit `context/state.json`; roadmap-sync writes it after the
  merge.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
- Archived 2026-12-29: skills 0.57.0 is in, doctor clean without a baseline.

## Done
- `@softure-ai/skills` ^0.56.0 to ^0.57.0 (manifest and the skills entry of the lockfile only); the installer
  refreshed the managed block of `AGENTS.md` (an entry with `origin:` is settled at its origin).
- `npx --no softure-skills doctor --fix --write`: 0 edits, no `queued-roadmap-settled-entry` (no queued roadmap); no
  baseline.

## Roadmap handoff
- **Status:** done
- **Done:** @softure-ai/skills 0.57.0; doctor clean without a baseline
