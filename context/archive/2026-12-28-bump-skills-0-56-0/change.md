---
change_id: bump-skills-0-56-0
title: "Bump @softure-ai/skills to 0.56.0"
status: archived
roadmap_item: null
issue: 2143
branch: claude/project-thread-vd6ou9
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The repository follows `@softure-ai/skills` 0.56.0 (from 0.55.0) and `npx --no softure-skills doctor` reports no
problem in `context/`: `context/changes/` holds only work in flight. Owner word: cockpit issue #2143.

## Context
Steps from `routines/package-updates.md`. 0.56.0 (SKILLS#160) adds the doctor failures `change-outside-active-roadmap`
(a folder in `context/changes/` that belongs to a queued roadmap) and `change-not-archived` (a finished change still
in `context/changes/`); the issue names the fix for each and allows `doctor --baseline` only when the fix cannot land
in the bump pull request.

## Constraints
- No release, no tag, no deploy.
- `worktree.cloudState: "action"`: the branch does not commit `context/state.json`; roadmap-sync writes it after the
  merge.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
- Archived 2026-12-28: skills 0.56.0 is in, four finished changes left context/changes/, doctor.yml checks out two
  commits, doctor clean without a baseline.

## Done
- `@softure-ai/skills` ^0.55.0 to ^0.56.0 (manifest and lock); the installer refreshed the managed block of
  `AGENTS.md`.
- Archived the four finished changes the doctor named (`change-not-archived`): `jobs-change-poll`,
  `jobs-react-zod-mini`, `loading-counters-take-a-nonce`, `marketing-kit-sound-tempo`. No `change-outside-active-roadmap`.
- `.github/workflows/doctor.yml`: the `context-doctor` checkout takes `fetch-depth: 2` (`ci-doctor-checkout-depth`),
  guarded by `tests/repo/ci-workflows.test.ts`.

## Roadmap handoff
- **Status:** done
- **Done:** @softure-ai/skills 0.56.0; context/changes/ holds only work in flight; doctor checkout depth 2
