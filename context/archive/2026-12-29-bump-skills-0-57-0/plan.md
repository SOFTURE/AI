# Plan: bump-skills-0-57-0

## Approach
One phase: install `@softure-ai/skills@^0.57.0` (lockfile: only the skills entry), keep the installer's `AGENTS.md`
update, run `doctor --fix --write` (nothing to move), then doctor, state and audit.

## Decisions (auto)
- D1 No `doctor --baseline`: the doctor is clean and `--fix` finds nothing.
- D2 `context/state.json` is not committed (cloudState `action`): roadmap-sync writes it after the merge.
- D3 The lockfile carries only the skills entry change: master's lockfile was restored and the entry edited.
- D4 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer).
- Done when: manifest, lockfile and installed package agree on 0.57.0; doctor exits 0 without a baseline; audit
  clean; typecheck, lint and tests/repo pass.

## Progress
- [x] Phase 1: skills 0.57.0 installed (9bbcf7f); installer refreshed the managed block of AGENTS.md; `doctor --fix
  --write`: 0 edits; doctor: `context/ contract OK`; audit: no high or critical advisory; typecheck and lint
  pass; tests/repo: 44 files pass (deploy-workflows needed `openssh-client` in the container).
