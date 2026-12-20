# Plan: bump-skills-0-48

## Approach
One phase: install `@softure-ai/skills@^0.48.0`, run the installer, `doctor --fix --write`, regenerate the context
state, run the sweep, the doctor, the audit and the gates.

## Decisions (auto)
- D1 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- D2 Edit a roadmap row or archive a queued roadmap only if the doctor reports `carried-target-settled` or
  `queued-roadmap-done`; otherwise no change in `context/foundation/`.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block, if it changes),
  `context/state.json` (if it changes), roadmap files (only on D2).
- Done when: the installed version is 0.48.0 (manifest, lockfile, npm latest); `doctor --fix --write` and `doctor`
  exit 0; `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` is clean; typecheck, lint and
  build pass.

## Progress
- [ ] Phase 1
