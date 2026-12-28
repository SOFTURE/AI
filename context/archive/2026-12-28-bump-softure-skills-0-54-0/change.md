---
change_id: bump-softure-skills-0-54-0
title: "Bump @softure-ai/skills to 0.54.0"
status: archived
roadmap_item: null
issue: 2130
branch: claude/project-thread-23r3uo
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The repository follows `@softure-ai/skills` 0.54.0 (from 0.53.0): the installer runs, `AGENTS.md` carries the
managed rule that with `worktree.cloudState: "action"` no branch commits `context/state.json`, and
`npx softure-skills doctor` reports no problem in `context/`, also against the base branch.

## Context
Owner's cockpit issue #2130, carried with the steps of `routines/package-updates.md`. `@softure-ai/skills` is the only
`@softure-ai/*` dependency of the root manifest resolved from npm; the other `@softure-ai/*` packages are workspaces
of this repository. This project runs `worktree.cloudState: "action"`, so 0.54.0 makes `npx softure-skills state` a
check only: the file is not committed on this branch.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.
- `context/state.json` stays as it is on `master` (doctor `state-written-on-branch`).

## Notes
- research skipped: a devDependency minor bump. The 0.54.0 release notes ask an adopting app for three steps: run the
  installer, keep `context/state.json` out of the pull request in `action` mode, and get doctor exit 0. All are
  applied here.
- frame skipped: no product question; the cockpit issue names the exact outcome.

## Decisions (auto)
- `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- The lockfile is master's with only the `@softure-ai/skills` entry and range changed: `npm install` also rewrote
  unrelated `dev`/`devOptional` flags, which are not part of this change.

## Done
- `@softure-ai/skills` ^0.53.0 to ^0.54.0 (manifest and lock; installed, lockfile and npm latest agree); the installer
  adds the `cloudState: "action"` rule for `context/state.json` to the managed block in `AGENTS.md`.
- `npx softure-skills state` leaves `context/state.json` unchanged; `doctor --sweep --json` lists nothing under
  `incomplete`.
- `doctor` and `doctor --base origin/master` exit 0; `doctor --audit` finds no high or critical advisory; typecheck
  and lint pass.
