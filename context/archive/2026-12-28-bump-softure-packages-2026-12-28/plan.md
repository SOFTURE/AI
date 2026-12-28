# Plan: bump-softure-packages-2026-12-28

## Approach
One phase: install `@softure-ai/skills@^0.53.0`, run the installer, regenerate the context state, run the sweep, the
doctor and the gates.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (managed block, written by the installer).
- Done when: the installed version is 0.53.0 (manifest, lockfile, npm latest); `doctor` exits 0;
  `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` finds no high or critical advisory;
  typecheck and lint pass. No project code changes, so no new test.

## Progress
- [x] Phase 1: skills 0.53.0 installed (manifest, lockfile, npm latest agree); installer adds the Performance block to AGENTS.md; state.json unchanged; sweep: 0 incomplete; doctor exit 0; doctor --audit clean; typecheck and lint pass.
