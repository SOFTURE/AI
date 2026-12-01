---
change_id: bump-skills-0-43
title: "Bump @softure-ai/skills to 0.43.0"
status: open
roadmap_item: null
issue: 1580
branch: claude/project-thread-xilq0d
created: 2026-12-01
updated: 2026-12-01
---

## Intent
The repository follows `@softure-ai/skills` 0.43.0 (from 0.42.1), the managed block of `AGENTS.md` and
`context/state.json` (schema version 3) are regenerated with it, every owner entry `doctor --sweep` lists as
incomplete is completed, and `npx softure-skills doctor` reports no problem in `context/`. Owner word: cockpit
issue #1580.

## Context
Steps from `routines/package-updates.md`. `@softure-ai/skills` is the only `@softure-ai/*` dependency of the root
manifest resolved from npm; the other `@softure-ai/*` packages are workspaces of this repository.

## Constraints
- No release, no tag, no deploy.

## Notes
- research skipped: a devDependency bump; the release notes of 0.43.0 (SOFTURE/SKILLS#120) name the only steps an
  adopting project takes: regenerate `context/state.json` (schema version 3) and complete the owner entries the
  sweep lists under `incomplete`.
- frame skipped: no product question; the owner's word names the outcome.
