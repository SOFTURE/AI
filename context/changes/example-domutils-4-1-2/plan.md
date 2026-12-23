# Plan: example-domutils-4-1-2

## Approach
One phase: refresh the packed workspace packages' entries in the example app's lockfile so it records their current
dependencies, which drops `css-select` 5 and `domutils` 3.2.2; verify and gate.

## Decisions (auto)
- D1 Refresh the stale `@softure-ai/*` entries instead of adding an override: the old parents (`node-html-parser`,
  `node-html-markdown`) are no longer wanted by any package, so the lockfile should not carry them at all.
- D2 Accept the third-party moves the refresh brings (OpenTelemetry, Playwright 1.66.1, markdown-it): they are what the
  current packed packages ask for, and Playwright now matches the root lockfile.
- D3 No release: the example app is not published and no package manifest changes.

## Phase 1: refresh the lockfile (test-after)
- Files: `examples/next-app/package-lock.json`.
- Done when: the lockfile has no `domutils` at or below 4.0.2; `npm install --package-lock-only` leaves it unchanged;
  `npm ci` and `npm ls domutils` are clean; `npm audit --package-lock-only` no longer lists `domutils`; CI's example-app
  jobs are green on the pull request.

## Progress
- [ ] Phase 1
