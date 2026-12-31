---
change_id: bump-softure-packages-2026-12-31
title: "Bump ws to 8.23.2 for two high advisories"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-de4oig
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
The nightly package-update run leaves the repository with no high or critical advisory: the transitive `ws`
(brought by `happy-dom` and by `puppeteer-core` through `hyperframes`) moves from 8.23.1 to 8.23.2, the lowest
version that fixes GHSA-rx28-c24h-x234 and GHSA-w7p6-25gg-jppr (both high, range `>=8.0.0 <8.23.2`).

## Context
Nightly package-update routine (`routines/package-updates.md`). `@softure-ai/skills` is the only `@softure-ai/*`
dependency of the root manifest resolved from npm and is current (0.57.0 in the manifest, the lockfile and npm
latest); the other `@softure-ai/*` packages are workspaces of this repository. Every pinned third-party action is on
the newest release of its major. `npx softure-skills doctor --audit` reports `ws` high.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.
- `context/state.json` is not written on the branch (`worktree.cloudState: "action"`).

## Notes
- research skipped: a patch bump of one transitive package inside its declared ranges (`^8.x` in both dependents);
  the 8.23.2 release only fixes the two advisories.
- frame skipped: no product question; the routine names the exact outcome.

## Decisions (auto)
- The lockfile entry moves to the lowest fixed version (8.23.2), not to the newest (8.23.4), as the routine asks.
- The run works on the session branch `claude/project-thread-de4oig` instead of `claude/bump-softure-2026-12-31`:
  the hosted session may push only to its own branch.

## Done
- `node_modules/ws` in `package-lock.json`: 8.23.1 to 8.23.2 (only that entry changes; `npm ci` installs it for both
  dependents).
- `doctor --audit` finds no high or critical advisory; the doctor exits 0; the gates pass.
