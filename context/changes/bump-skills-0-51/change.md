---
change_id: bump-skills-0-51
title: "Bump @softure-ai/skills to 0.51.0"
status: active
roadmap_item: null
issue: 1979
branch: claude/project-thread-5i64jg
created: 2026-12-23
updated: 2026-12-23
---

## Intent
The repository follows `@softure-ai/skills` 0.51.0 (from 0.50.1), `npx --no softure-skills doctor` reports no problem
in `context/`, and no project workflow, doc or script calls a bare `npx softure-skills`. Owner word: cockpit issue
#1979.

## Context
Steps from `routines/package-updates.md`. `@softure-ai/skills` is the only `@softure-ai/*` dependency of the root
manifest resolved from npm. 0.51.0 dates `wt-roadmap.py released` in the workflow time zone, replaces bare
`npx softure-skills` with `npx --no softure-skills` (project) or `npx --yes --package @softure-ai/skills@<version>`
(CI), fails the doctor with `workflow-shape` on an invalid `migrations`, and pins `actions/checkout` to a SHA in the
workflows the installer prints.

## Constraints
- No release, no tag, no deploy.
- `context/state.json` is written only by `npx --no softure-skills state`.

## Notes
- research skipped: a devDependency bump; the owner's issue summarises the release notes, and the doctor run after
  the install plus a search for bare `npx softure-skills` are the checks that matter.
- frame skipped: no product question; the owner's word names the outcome.
