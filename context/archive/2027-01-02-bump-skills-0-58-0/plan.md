# Plan: bump-skills-0-58-0

## Approach
One phase: install `@softure-ai/skills@^0.58.0` (lockfile: only the skills entry), keep the installer's `AGENTS.md`
update, run `doctor --fix --write` (nothing to remove), then doctor, state and audit.

## Decisions (auto)
- D1 No `doctor --baseline`: the doctor is clean and `--fix` finds nothing.
- D2 `context/state.json` is not committed (cloudState `action`): roadmap-sync writes it after the merge; `state`
  leaves it unchanged anyway.
- D3 No roadmap row is reset to `done_code (...; waiting: release)`: no row came from a bare `done_code`.
- D4 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer).
- Done when: manifest, lockfile and installed package agree on 0.58.0; doctor exits 0 without a baseline; audit
  clean; typecheck, lint, tests and build pass.

## Progress
- [x] Phase 1: skills 0.58.0 installed (97c4235); installer refreshed the managed block of AGENTS.md; `doctor --fix
  --write`: 0 edits; doctor: `context/ contract OK`; sweep: 0 incomplete; audit: no high or critical advisory;
  typecheck, lint and build pass; tests run in the pre-push hook (full suite, lockfile changed) and in CI.
