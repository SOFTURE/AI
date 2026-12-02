# Plan: bump-softure-packages-2026-12-02

## Approach
One phase: raise the `minimatch` override floor to the first fixed version, run `npm audit fix` for `ws`, and
verify with the doctor's audit and the gates.

## Decisions (auto)
- D1 Change-id follows `routines/package-updates.md` (`bump-softure-packages-<date>`); the branch stays the
  session branch, as the harness requires.
- D2 The `minimatch` override floor goes to `^11.0.8` (the first fixed version) rather than staying at `^11.0.4`:
  the override is what pins it, so the floor is the guard against a regression.
- D3 `npm audit fix` takes the newest versions within range (minimatch 11.0.10, ws 8.23.1), not the lowest fixed
  ones: both are patch or minor steps in range, and the next `npm audit fix` would take them anyway.

## Phase 1 (test-after)
- Files: `package.json` (override), `package-lock.json`.
- Done when: `npm audit` reports 0 vulnerabilities, `npx softure-skills doctor --audit` and `doctor` exit 0, and
  typecheck, lint and the tests pass.

## Progress
- [x] Phase 1 (a486579): `minimatch` override `^11.0.4` to `^11.0.8`, `npm audit fix`: minimatch 11.0.4 to 11.0.10
  (`@isaacs/nonrecursive-glob-match` 1.0.3 to 1.1.0), ws 8.22.0 to 8.23.1. `npm audit`: 0 vulnerabilities;
  `doctor --audit` exit 0; doctor exit 0. Gates: typecheck OK, lint OK (ESLint and the language gate); tests in the
  pre-push hook.
