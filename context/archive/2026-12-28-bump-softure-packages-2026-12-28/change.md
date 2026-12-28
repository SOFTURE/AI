---
change_id: bump-softure-packages-2026-12-28
title: "Bump @softure-ai/skills to 0.53.0"
status: archived
roadmap_item: null
issue: 2126
branch: claude/bump-softure-2026-12-28
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The repository follows `@softure-ai/skills` 0.53.0 (from 0.52.0): the installer runs, `AGENTS.md` carries the new
managed Performance conventions, `context/state.json` is regenerated, and `npx softure-skills doctor` reports no
problem in `context/`.

## Context
Nightly package-update routine (`routines/package-updates.md`); also carries the owner's cockpit issue #2126. `@softure-ai/skills` is the only `@softure-ai/*`
dependency of the root manifest resolved from npm; the other `@softure-ai/*` packages are workspaces of this
repository. `npx softure-skills doctor --audit` finds no high or critical advisory.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.

## Notes
- research skipped: a devDependency minor bump. The 0.53.0 release notes ask an adopting app for two steps only: run
  the installer (the managed rules gain a Performance block) and regenerate `context/state.json` (HTML comments leave
  owner texts, ids stay). Both are applied here.
- frame skipped: no product question; the routine names the exact outcome.

## Decisions (auto)
- `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.

## Done
- `@softure-ai/skills` ^0.52.0 to ^0.53.0 (manifest and lock; installed, lockfile and npm latest agree); the installer
  adds the Performance block to the managed Conventions in `AGENTS.md`.
- `npx softure-skills state` leaves `context/state.json` unchanged (no owner text carries HTML comments);
  `doctor --sweep --json` lists nothing under `incomplete`.
- `doctor --audit` finds no high or critical advisory; the doctor exits 0; typecheck and lint pass.
