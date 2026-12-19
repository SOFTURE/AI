# Plan: bump-skills-0-47

## Approach
One phase: install `@softure-ai/skills@^0.47.0`, run the installer, regenerate the context state, run the sweep,
the doctor, the audit and the gates.

## Decisions (auto)
- D1 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- D2 Rename an open change only if the doctor reports `change-id-reused`; otherwise no change in `context/changes/`.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block, if it changes),
  `context/state.json` (if it changes), an open change folder (only on `change-id-reused`).
- Done when: the installed version is 0.47.0 (manifest, lockfile, npm latest); `doctor` exits 0;
  `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` is clean; typecheck, lint and build pass.

## Progress
- [x] Phase 1 (a25f307): skills 0.47.0 installed (manifest, lockfile, npm latest agree); installer left AGENTS.md
  unchanged; doctor exit 0 with no `change-id-reused` (no open change renamed); sweep: 0 incomplete;
  doctor --audit: no high or critical advisory; typecheck, lint (language gate included), build and tests/repo
  (38 files) pass.
