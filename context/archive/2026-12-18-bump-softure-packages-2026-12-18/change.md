---
change_id: bump-softure-packages-2026-12-18
title: "Bump @softure-ai/skills to 0.46.1"
status: archived
roadmap_item: null
issue: null
branch: claude/bump-softure-2026-12-18
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
The repository follows `@softure-ai/skills` 0.46.1 (from 0.46.0): the installer runs, `context/state.json` is
regenerated, and `npx softure-skills doctor` reports no problem in `context/`.

## Context
Nightly package-update routine (`routines/package-updates.md`). `@softure-ai/skills` is the only `@softure-ai/*`
dependency of the root manifest resolved from npm; the other `@softure-ai/*` packages are workspaces of this
repository. `npx softure-skills doctor --audit` finds no high or critical advisory (npm audit: 0 at any level).

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.

## Notes
- research skipped: a devDependency patch bump. The 0.46.0 to 0.46.1 package diff (npm tarballs) touches only
  `WORKFLOW.md` and `softure-worktree/scripts/wt-roadmap.py`: `roadmap-sync` now also settles rows of queued
  roadmaps (`context/foundation/roadmaps/roadmap-<name>.md`) in their own files. No step is asked of an adopting app.
- frame skipped: no product question; the routine names the exact outcome.

## Decisions (auto)
- `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.

## Done
- `@softure-ai/skills` ^0.46.0 to ^0.46.1 (manifest and lock; installed, lockfile and npm latest agree); the installer
  leaves `AGENTS.md` unchanged.
- `npx softure-skills state` leaves `context/state.json` unchanged; `doctor --sweep --json` lists nothing under
  `incomplete`.
- `doctor --audit` finds no high or critical advisory; the doctor exits 0; typecheck and lint pass.
