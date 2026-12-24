---
change_id: bump-skills-0-52-0
title: "Bump @softure-ai/skills to 0.52.0"
status: archived
roadmap_item: null
issue: 2026
branch: claude/project-thread-naerx8
created: 2026-12-24
updated: 2026-12-24
archived_at: 2026-12-24
---

## Intent
The repository follows `@softure-ai/skills` 0.52.0 (from 0.51.1), `npx --no softure-skills doctor` reports no problem
in `context/` (no `archive-handoff-missing`), and the skills CLI the workflows fetch with npx runs with
`--ignore-scripts` instead of the `npm_config_ignore_scripts` environment variable. Owner word: cockpit issue #2026.

## Context
Steps from `routines/package-updates.md`. 0.52.0 adds the doctor failure `archive-handoff-missing` (cloudState
`action` only) and moves the workflows the installer prints to `npx --yes --ignore-scripts --package
@softure-ai/skills@<version>`; the older environment-variable form is a doctor note `ci-npx-install-scripts`.

## Constraints
- No release, no tag, no deploy.
- `context/state.json` is written only by `npx --no softure-skills state`.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
- Archived 2026-12-24: skills 0.52.0 is in, roadmap-sync.yml skips install scripts with the flag, doctor clean.

## Done
- `@softure-ai/skills` ^0.51.1 to ^0.52.0 (manifest and lock; installed version agrees); the installer refreshed the
  `context-doctor` line of the managed block of `AGENTS.md`.
- `.github/workflows/roadmap-sync.yml` runs `npx --yes --ignore-scripts --package "@softure-ai/skills@${version}"`
  (version from the lockfile) and no longer sets `npm_config_ignore_scripts`; `tests/repo/ci-workflows.test.ts`
  guards it, `findUnpinnedNpx` included.
- doctor.yml's `context-doctor` job already runs the lockfile's doctor (`npm ci`, `npx --no`), so it needed no edit.
- `npx --no softure-skills state` leaves `context/state.json` unchanged; the doctor reports no failure and no note
  (no `archive-handoff-missing`).

## Roadmap handoff
- **Status:** done
- **Done:** @softure-ai/skills 0.52.0; roadmap-sync.yml runs the skills CLI with `--ignore-scripts`
