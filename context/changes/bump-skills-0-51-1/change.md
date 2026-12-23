---
change_id: bump-skills-0-51-1
title: "Bump @softure-ai/skills to 0.51.1"
status: in_progress
roadmap_item: null
issue: 2021
branch: claude/project-thread-xxbi2n
created: 2026-12-23
updated: 2026-12-23
---

## Intent
The repository follows `@softure-ai/skills` 0.51.1 (from 0.51.0), `npx --no softure-skills doctor` reports no problem
in `context/`, and the `actions/checkout` pins in `roadmap-sync.yml` and the `context-doctor` job run on Node.js 24.
Owner word: cockpit issue #2021.

## Context
Steps from `routines/package-updates.md`. 0.51.1 (SOFTURE/SKILLS#147) moves the `actions/checkout` pin in the
workflows the installer prints from v4.4.0 (Node.js 20) to v7.0.1 (Node.js 24), still by full commit SHA.

## Constraints
- No release, no tag, no deploy.
- `context/state.json` is written only by `npx --no softure-skills state`.

## Notes
- research skipped: a devDependency bump; the owner's issue summarises the release notes, and the doctor run after
  the install plus a search of the workflow pins are the checks that matter.
- frame skipped: no product question; the owner's word names the outcome.
