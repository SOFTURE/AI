# Plan: bump-skills-0-49

## Approach
One phase: install `@softure-ai/skills@^0.49.0`, run the installer, `doctor --fix --write`, regenerate the context
state, run the sweep, the doctor, the audit and the gates.

## Decisions (auto)
- D1 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- D2 Edit a roadmap row only if the doctor reports `carried-target-unknown` or `carried-target-settled`; otherwise no
  change in `context/foundation/` or `context/archive/`.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block, if it changes),
  `context/state.json` (if it changes), roadmap files (only on D2).
- Done when: the installed version is 0.49.0 (manifest, lockfile, npm latest); `doctor --fix --write` and `doctor`
  exit 0; `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` is clean; typecheck, lint and
  build pass.

## Progress
- [x] Phase 1 (88996da): skills 0.49.0 installed (manifest, lockfile, npm latest agree); installer left AGENTS.md
  unchanged; `doctor --fix --write`: 0 edits, 0 failures (no `carried-target-unknown`, no `carried-target-settled`);
  `state` left context/state.json unchanged; doctor exit 0; sweep: 0 incomplete; doctor --audit: no high or critical
  advisory; typecheck, lint (language gate included), build and tests/repo (38 files, 1055 passed) pass.
