# Plan: bump-softure-packages-2026-12-01

## Approach
One phase: install `@softure-ai/skills` 0.42.1, run the installer, regenerate `context/state.json`, run the doctor
and the new dependency audit.

## Decisions (auto)
- D1 Change-id follows `routines/package-updates.md` (`bump-softure-packages-<date>`); the branch stays the
  session branch, as the harness requires.
- D2 The installer's hint to add `"project"` to `context/workflow.json` is left out, as in the earlier bumps: the
  doctor passes without it and `state.json` already carries the project name.

## Phase 1 (test-after)
- Files: `package.json`, `package-lock.json`, and whatever the installer and `npx softure-skills state` rewrite.
- Done when: the installed, locked and newest npm versions are 0.42.1, the doctor exits 0, the audit finds no high
  or critical advisory, and typecheck, lint and the repository tests pass.

## Progress
- [x] Phase 1 (d93ee0e): skills 0.42.1 installed (manifest, lock, installed and newest on npm agree); the installer
  rewrote the managed block of `AGENTS.md` (issue filing through `gh api`, cockpit word for owner-reserved actions,
  COCKPIT author check); `npx softure-skills state` regenerated `context/state.json` (`owner_queue` empty before and
  after; `open_changes` now lists the open changes in `context/changes/`); doctor exit 0; `doctor --audit` no high or
  critical advisory (`npm audit`: 0 vulnerabilities). Gates: typecheck OK, lint OK (ESLint and the language gate),
  `vitest run tests/repo` 35 files, 1366 tests (1285 passed, 81 skipped).
