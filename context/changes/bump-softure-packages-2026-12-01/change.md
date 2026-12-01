---
change_id: bump-softure-packages-2026-12-01
title: "Bump @softure-ai/skills to 0.42.1"
status: planned
roadmap_item: null
issue: null
branch: claude/project-thread-55pmu1
created: 2026-12-01
updated: 2026-12-01
---

## Intent
The repository follows the newest `@softure-ai/skills` (0.41.2 to 0.42.1), the managed block of `AGENTS.md` and
`context/state.json` are regenerated with it, and `npx softure-skills doctor` reports no problem in `context/`.

## Context
Nightly package-update routine (`routines/package-updates.md`). `@softure-ai/skills` is the only `@softure-ai/*`
dependency of the root manifest; the other `@softure-ai/*` packages are workspaces of this repository.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.

## Notes
- frame skipped: no product question; the routine names the exact outcome.
