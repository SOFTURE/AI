# Plan: bump-softure-skills-0-54-0

## Approach
One phase: install `@softure-ai/skills@^0.54.0`, run the installer, check the context state without committing it,
run the sweep, the doctor (also against the base branch) and the gates.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (managed block, written by the installer).
- Done when: the installed version is 0.54.0 (manifest, lockfile, npm latest); `doctor` and `doctor --base
  origin/master` exit 0; `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` finds no high or
  critical advisory; `context/state.json` is not in the diff; typecheck and lint pass. No project code changes, so no
  new test.

## Progress
- [x] Phase 1: skills 0.54.0 installed (manifest, lockfile, npm latest agree); installer adds the `cloudState: "action"` state.json rule to AGENTS.md; state.json unchanged and not committed; sweep: 0 incomplete; doctor and doctor --base origin/master exit 0; doctor --audit clean; typecheck and lint pass.
