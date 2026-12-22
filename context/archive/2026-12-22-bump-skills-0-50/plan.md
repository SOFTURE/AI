# Plan: bump-skills-0-50

## Approach
One phase: install `@softure-ai/skills@^0.50.0`, run the installer, regenerate the context state (schema version 5),
run `doctor --fix --write`, then the sweep, the doctor, the audit and the gates.

## Decisions (auto)
- D1 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- D2 Edit owner steps only if the doctor reports `owner-step-duplicate` (merged by `doctor --fix --write`); no
  existing owner step is rewritten as `owner step (after release): ...` unless one can only be done after a release.
- D4 Install 0.50.1, the npm latest: a patch on top of the 0.50.0 the owner named, inside the same minor; the
  manifest range is `^0.50.1`.
- D3 `autonomy.reports` stays as it is: the report routine setting is the coordinator's, not part of this bump.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block, if it changes),
  `context/state.json`, roadmap files (only on D2).
- Done when: the installed version is 0.50.0 (manifest, lockfile, npm latest); `context/state.json` carries schema
  version 5; `doctor --fix --write` and `doctor` exit 0; `doctor --sweep --json` lists nothing under `incomplete`;
  `doctor --audit` is clean; typecheck, lint and build pass.

## Progress
- [x] Phase 1 (052d4fc): skills 0.50.1 installed (manifest, lockfile, npm latest agree); the installer updated the
  managed block of AGENTS.md (owner steps after a release, `release_pending`, reports off); `state` wrote
  context/state.json with schema version 5 and `release_pending: null`; `doctor --fix --write`: 0 edits, 0 failures
  (no `owner-step-duplicate`); doctor exit 0; sweep: 0 incomplete; doctor --audit: no high or critical advisory;
  typecheck, lint (language gate included), build and tests/repo (1056 passed after installing openssh-client in the
  container) pass.
