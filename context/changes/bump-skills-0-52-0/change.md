---
change_id: bump-skills-0-52-0
title: "Bump @softure-ai/skills to 0.52.0"
status: open
roadmap_item: null
issue: 2026
branch: claude/project-thread-naerx8
created: 2026-12-24
updated: 2026-12-24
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
