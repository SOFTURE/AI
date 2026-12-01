# Plan: bump-skills-0-43

## Approach
One phase: install `@softure-ai/skills@^0.43.0`, run the installer, regenerate the context state, complete the
owner entries the sweep lists, run the doctor and the gates.

## Decisions (auto)
- D1 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md`, `context/state.json` (and the source files of any owner
  entry the sweep lists).
- Done when: the installed version is 0.43.0 (manifest, lockfile, npm latest); `doctor` exits 0;
  `doctor --sweep --json` lists nothing under `incomplete`; typecheck, lint and tests pass.

## Progress
- [ ] Phase 1
