# Plan: bump-skills-0-56-0

## Approach
One phase: install `@softure-ai/skills@^0.56.0` (lockfile: only the skills entry), keep the installer's `AGENTS.md`
update, add a repository test for the `context-doctor` checkout depth the 0.56.0 doctor requires; then doctor and
audit.

## Decisions (auto)
- D1 No `doctor --baseline`: the doctor is clean.
- D2 `context/state.json` is not committed (cloudState `action`): roadmap-sync writes it after the merge.
- D3 The lockfile carries only the skills entry change; `npm install` rewrote unrelated `dev`/`libc` flags in this
  container, so master's lockfile was restored and the entry edited.
- D4 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer), `tests/repo/ci-workflows.test.ts`.
- Test: the `context-doctor` job has one checkout with `fetch-depth: 2`; seen red against a checkout without it.
- Done when: manifest, lockfile and installed package agree on 0.56.0; doctor exits 0 without a baseline; audit
  clean; typecheck, lint and tests/repo pass.

## Progress
- [x] Phase 1: skills 0.56.0 installed (npm ci installs 0.56.0); installer refreshed the managed block of AGENTS.md;
  the checkout test failed without `fetch-depth` (1 failed) and passes with it (47 of 47); doctor: `context/ contract
  OK`; audit: no high or critical advisory.
