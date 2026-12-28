---
change_id: bump-softure-skills-0-55-0
title: "Bump @softure-ai/skills to 0.55.0"
status: archived
roadmap_item: null
issue: 2133
branch: claude/project-thread-skl27j
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The repository follows `@softure-ai/skills` 0.55.0 (from 0.54.0): the installer runs, the `context-doctor` job checks
out with `fetch-depth: 2` so `state-written-on-branch` can compare a pull request's merge commit with its first parent,
and `npx softure-skills doctor` reports no problem in `context/`, including the new `ci-doctor-checkout-depth` check.

## Context
Owner's cockpit issue #2133, carried with the steps of `routines/package-updates.md`. 0.55.0 makes a `pull_request`
doctor run that cannot read the base tip fail, and adds `ci-doctor-checkout-depth` for `worktree.cloudState: "action"`,
which this project runs. No workflow pins a skills version: `roadmap-sync.yml` reads it from the lockfile and
`doctor.yml` runs the installed package.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.
- `context/state.json` stays as it is on `master` (doctor `state-written-on-branch`).

## Notes
- research skipped: a devDependency minor bump whose release notes name the exact steps (bump, installer,
  `fetch-depth: 2` on the `context-doctor` checkout, no `context/state.json` in the pull request, doctor exit 0).
- frame skipped: no product question; the cockpit issue names the exact outcome.

## Decisions (auto)
- `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- The lockfile is master's with only the `@softure-ai/skills` range, version, URL and integrity changed: `npm install`
  also rewrites unrelated `dev`/`devOptional` flags, which are not part of this change.

## Done
- `@softure-ai/skills` ^0.54.0 to ^0.55.0 (manifest and lock; installed, lockfile and npm latest agree); the installer
  adds the `fetch-depth: 2` note for the `context-doctor` job to the managed block in `AGENTS.md`.
- `.github/workflows/doctor.yml`: the `context-doctor` checkout has `fetch-depth: 2`.
- `npx softure-skills state` leaves `context/state.json` unchanged; `doctor --sweep --json` lists nothing under
  `incomplete`.
- `doctor` and `doctor --base origin/master` exit 0; `doctor --audit` finds no high or critical advisory.
