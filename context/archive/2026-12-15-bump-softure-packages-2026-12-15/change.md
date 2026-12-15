---
change_id: bump-softure-packages-2026-12-15
title: "Bump @softure-ai/skills to 0.45.2"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-nws8ep
created: 2026-12-15
updated: 2026-12-15
archived_at: 2026-12-15
---

## Intent
The repository follows `@softure-ai/skills` 0.45.2 (from 0.44.1): the managed block of `AGENTS.md` is refreshed
with it, `context/state.json` is regenerated, and `npx softure-skills doctor` reports no problem in `context/`.

## Context
Nightly package-update routine (`routines/package-updates.md`). `@softure-ai/skills` is the only `@softure-ai/*`
dependency of the root manifest resolved from npm; the other `@softure-ai/*` packages are workspaces of this
repository. `npx softure-skills doctor --audit` finds no high or critical advisory.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.

## Notes
- research skipped: a devDependency bump; the release notes of 0.45.0, 0.45.1 and 0.45.2 (SOFTURE/SKILLS tags) add
  an opt-in `worktree.cloudState: "action"` with a `roadmap-sync` workflow, read handoff keys without bold, and stop
  a queued roadmap's open change from holding a release close. This project does not set `cloudState`, so the only
  step for it is the installer run and a regenerated state.
- frame skipped: no product question; the routine names the exact outcome.

## Decisions (auto)
- `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- `worktree.cloudState` stays unset (default flow); adopting `"action"` is a separate decision, not part of a bump.

## Done
- `@softure-ai/skills` ^0.44.1 to ^0.45.2 (manifest and lock; installed, lockfile and npm latest agree); the
  installer refreshed the managed block of `AGENTS.md` (the `cloudState: "action"` note under Merging).
- `npx softure-skills state` leaves `context/state.json` unchanged; `doctor --sweep --json` lists nothing under
  `incomplete`.
- `doctor --audit` finds no high or critical advisory; the doctor exits 0; typecheck and lint pass.
