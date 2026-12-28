---
change_id: bump-skills-0-56-0
title: "Bump @softure-ai/skills to 0.56.0"
status: archived
roadmap_item: null
issue: 2143
branch: claude/project-thread-vd6ou9
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The repository follows `@softure-ai/skills` 0.56.0 (from 0.55.0) and `npx --no softure-skills doctor` reports no
problem in `context/`: `context/changes/` holds only work in flight. Owner word: cockpit issue #2143.

## Context
Steps from `routines/package-updates.md`. 0.56.0 (SKILLS#160) adds the doctor failures `change-outside-active-roadmap`
(a folder in `context/changes/` that belongs to a queued roadmap) and `change-not-archived` (a finished change still
in `context/changes/`); the issue names the fix for each and allows `doctor --baseline` only when the fix cannot land
in the bump pull request.

## Constraints
- No release, no tag, no deploy.
- `worktree.cloudState: "action"`: the branch does not commit `context/state.json`; roadmap-sync writes it after the
  merge.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
- The branch first started from a stale local `origin/master` and archived four changes and set `fetch-depth: 2`
  that master had already settled (PR #2140 and the 0.55.0 bump); merging master took master's version of both, so
  this change keeps only the bump and the checkout guard test.
- Archived 2026-12-28: skills 0.56.0 is in, `context/changes/` holds only its README, doctor clean without a baseline.

## Done
- `@softure-ai/skills` ^0.55.0 to ^0.56.0 (manifest and the skills entry of the lockfile only); the installer
  refreshed the managed block of `AGENTS.md` (queued roadmap items go to `context/backlog/roadmap-<slug>/`).
- `npx --no softure-skills doctor`: no `change-outside-active-roadmap`, no `change-not-archived` (master had already
  archived the four delivered changes in PR #2140); no baseline.
- `tests/repo/ci-workflows.test.ts` guards the `fetch-depth: 2` checkout of the `context-doctor` job
  (`ci-doctor-checkout-depth`), which master already has.

## Roadmap handoff
- **Status:** done
- **Done:** @softure-ai/skills 0.56.0; doctor clean without a baseline
