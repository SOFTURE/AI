---
change_id: bump-softure-packages-2026-12-05
title: "Bump @softure-ai/skills to 0.44.0"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-xelpl0
created: 2026-12-05
updated: 2026-12-05
archived_at: 2026-12-05
---

## Intent
The repository follows `@softure-ai/skills` 0.44.0 (from 0.43.0): the managed block of `AGENTS.md` and
`context/state.json` (schema version 4, `owner_queue_pending`) are regenerated with it, and
`npx softure-skills doctor` reports no problem in `context/`.

## Context
Nightly package-update routine (`routines/package-updates.md`). `@softure-ai/skills` is the only `@softure-ai/*`
dependency of the root manifest resolved from npm; the other `@softure-ai/*` packages are workspaces of this
repository. `npx softure-skills doctor --audit` finds no high or critical advisory.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.

## Notes
- research skipped: a devDependency bump; the package diff between 0.43.0 and 0.44.0 (read from the npm tarballs,
  the release notes repository is out of this session's reach) only adds `owner_queue_pending` to the state schema
  (version 4) and a rule that post-deploy checks the run can do are run checks, not owner entries. The only steps
  for an adopting project: run the installer and regenerate `context/state.json`.
- frame skipped: no product question; the routine names the exact outcome.

## Decisions (auto)
- `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.

## Done
- `@softure-ai/skills` ^0.43.0 to ^0.44.0 (manifest and lock; installed, lockfile and npm latest agree); the
  installer refreshed the managed block of `AGENTS.md`.
- `npx softure-skills state` regenerated `context/state.json` to schema version 4 (`owner_queue_pending: []`);
  `owner_queue` is empty, so `doctor --sweep --json` lists nothing under `incomplete`.
- `doctor --audit` finds no high or critical advisory; the doctor exits 0; typecheck and lint pass.
