# Plan: bump-softure-packages-2026-12-15

## Approach
One phase: install `@softure-ai/skills@^0.45.2`, run the installer, regenerate the context state, run the sweep, the
doctor and the gates.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md`, `context/state.json`.
- Done when: the installed version is 0.45.2 (manifest, lockfile, npm latest); `doctor` exits 0;
  `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` finds no high or critical advisory;
  typecheck and lint pass. No project code changes, so no new test.

## Progress
- [x] Phase 1: skills 0.45.2 installed (manifest, lockfile, npm latest agree); managed block refreshed; state.json unchanged; sweep: 0 incomplete; doctor exit 0; doctor --audit clean; typecheck and lint pass.
