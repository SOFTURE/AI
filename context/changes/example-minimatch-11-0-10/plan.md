# Plan: example-minimatch-11-0-10

## Approach
One phase: raise the example app's `minimatch` override floor to `^11.0.10`, regenerate the lockfile with
`npm install --package-lock-only`, verify and run the gates.

## Decisions (auto)
- D1 Raise the existing override instead of only refreshing the lockfile: the floor then excludes the vulnerable
  versions for any later resolve.
- D2 Range `^11.0.10` (the advisory's fixed version), so later patches flow in.

## Phase 1: override floor (test-after)
- Files: `examples/next-app/package.json`, `examples/next-app/package-lock.json`.
- Done when: the lockfile has no `minimatch` below 11.0.10; the lockfile diff touches only the `minimatch` entry;
  `npm ci --dry-run` in `examples/next-app/` resolves; `npm audit --package-lock-only` no longer lists `minimatch`;
  typecheck and lint pass; CI's example-app job is green on the pull request.

## Progress
- [x] Phase 1 (58d6f76): override floor `minimatch` `^11.0.10` in `examples/next-app/package.json`;
  `npm install --package-lock-only` moves minimatch 11.0.9 to 11.0.10, lockfile diff limited to that entry;
  `npm ci --dry-run` resolves; `npm audit --package-lock-only` no longer lists `minimatch`; pre-commit language gate
  green.
