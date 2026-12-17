# Plan: bump-skills-0-46

## Approach
One phase: install `@softure-ai/skills@^0.46.0`, run the installer, regenerate the context state, run the sweep,
the doctor, the audit and the gates.

## Decisions (auto)
- D1 `worktree.syncPush` stays unset (default `"token"`): master requires no status checks, and the project's
  `roadmap-sync` workflow (which lands its commit through a bot pull request) keeps working; the doctor's new
  `roadmap-sync-push` check passes.
- D2 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block, if it changes),
  `context/state.json` (if it changes).
- Done when: the installed version is 0.46.0 (manifest, lockfile, npm latest); `doctor` exits 0;
  `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` is clean; typecheck, lint and build pass.

## Progress
- [x] Phase 1 (63123c9): skills 0.46.0 installed (manifest, lockfile, npm latest agree); installer left AGENTS.md
  unchanged; `npx softure-skills state` left state.json unchanged; sweep: 0 incomplete; doctor exit 0; doctor --audit:
  no high or critical advisory; typecheck, lint (language gate included), build and tests/repo pass.
