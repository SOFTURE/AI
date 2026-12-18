# Plan: bump-softure-packages-2026-12-18

## Approach
One phase: install `@softure-ai/skills@^0.46.1`, run the installer, regenerate the context state, run the sweep, the
doctor and the gates.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`.
- Done when: the installed version is 0.46.1 (manifest, lockfile, npm latest); `doctor` exits 0;
  `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` finds no high or critical advisory;
  typecheck and lint pass. No project code changes, so no new test.

## Progress
- [x] Phase 1: skills 0.46.1 installed (manifest, lockfile, npm latest agree); installer leaves AGENTS.md unchanged; state.json unchanged; sweep: 0 incomplete; doctor exit 0; doctor --audit clean; typecheck and lint pass.
