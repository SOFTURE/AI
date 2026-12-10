# Plan: example-css-what-8-1-0

## Approach
One phase: the same scoped override as the root (`css-select > css-what ^8.1.0`) in the example app, the
`css-what` lockfile entry moved to 8.1.0, verified and gated.

## Decisions (auto)
- D1 Mirror the root fix (scoped override, `^8.1.0`) so both lockfiles resolve alike.
- D2 No release: the example app is not published.

## Phase 1: scoped override (test-after)
- Files: `examples/next-app/package.json`, `examples/next-app/package-lock.json`.
- Done when: the lockfile has one `css-what`, 8.1.0, and the diff touches only that entry; `npm install
  --package-lock-only` leaves it unchanged; `npm ci` and `npm ls css-what` are clean; `npm audit --package-lock-only`
  no longer lists `css-what`; CI's example-app jobs are green on the pull request.

## Progress
- [ ] Phase 1
