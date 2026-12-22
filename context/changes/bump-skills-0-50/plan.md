# Plan: bump-skills-0-50

## Approach
One phase: install `@softure-ai/skills@^0.50.0`, run the installer, regenerate the context state (schema version 5),
run `doctor --fix --write`, then the sweep, the doctor, the audit and the gates.

## Decisions (auto)
- D1 `project` stays unset in `context/workflow.json`, as decided in earlier skills bumps.
- D2 Edit owner steps only if the doctor reports `owner-step-duplicate` (merged by `doctor --fix --write`); no
  existing owner step is rewritten as `owner step (after release): ...` unless one can only be done after a release.
- D3 `autonomy.reports` stays as it is: the report routine setting is the coordinator's, not part of this bump.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block, if it changes),
  `context/state.json`, roadmap files (only on D2).
- Done when: the installed version is 0.50.0 (manifest, lockfile, npm latest); `context/state.json` carries schema
  version 5; `doctor --fix --write` and `doctor` exit 0; `doctor --sweep --json` lists nothing under `incomplete`;
  `doctor --audit` is clean; typecheck, lint and build pass.

## Progress
- [ ] Phase 1
