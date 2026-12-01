# Plan: example-cross-spawn-7-1

## Approach
One phase: `npm update cross-spawn --package-lock-only` in `examples/next-app/`, then verify the lockfile and run the
gates.

## Decisions (auto)
- D1 Lockfile-only update instead of an `overrides` entry: the dependent's range already admits 7.1.2, and an
  override would outlive the advisory.

## Phase 1: bump (test-after)
- Files: `examples/next-app/package-lock.json`.
- Done when: the lockfile has no `cross-spawn` below 7.1.0; the diff touches only that entry; `npm ci --dry-run` in
  `examples/next-app/` resolves; typecheck and lint pass; CI's example-app job is green on the pull request.

## Progress
- [x] Phase 1 (e48b9df): `npm update cross-spawn --package-lock-only` in `examples/next-app/`; cross-spawn 7.0.6 to
  7.1.2, diff limited to that entry; `npm ci --dry-run` resolves; `npm audit --package-lock-only` finds 0
  vulnerabilities.
