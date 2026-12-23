# Plan: security-hono-4-13-28

## Approach
One phase: `npm update hono --package-lock-only --ignore-scripts`, verify the lockfile diff, run the gates.

## Decisions (auto)
- D1 Take 4.13.28, the newest release inside the existing `^4.13.16` range, rather than exactly 4.13.26: same minor,
  later patches only, and it is what `npm update` resolves.
- D2 No override: every requirer's range already admits the fixed version.
- D3 No release: no published package's dependency ranges change.

## Phase 1: lockfile refresh (test-after)
- Files: `package-lock.json`.
- Done when: the lockfile has one `hono`, 4.13.28; the diff touches only its `version`, `resolved` and `integrity`
  (no flag-only changes); `npm ci` installs it and `npm ls hono` is clean; `npm audit --package-lock-only` no longer
  lists `hono`; the marketing-kit tests pass; typecheck and lint pass; CI is green on the pull request.

## Progress
- [x] Phase 1 (2fba649): lockfile `hono` 4.13.18 to 4.13.28 (3 lines: version, `resolved`, `integrity`), produced by
  `npm update hono --package-lock-only --ignore-scripts`; `npm ci` clean, `npm ls hono` 4.13.28 (deduped under
  `@hono/node-server`); `npm audit --package-lock-only` 0 vulnerabilities; `vitest run tools/marketing-kit` 138 files,
  2521 tests passed; typecheck passes.
