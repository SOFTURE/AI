# Plan: bump-softure-packages-2026-12-31

## Approach
One phase: move the root `ws` lockfile entry to 8.23.2, reinstall, run the audit, the doctor and the gates.

## Phase 1: bump (test-after)
- Files: `package-lock.json`.
- Done when: `npm ls ws` shows 8.23.2 for every dependent; `doctor --audit` finds no high or critical advisory;
  the doctor exits 0; typecheck, lint and the tests the pre-push hook selects pass. No project code changes, so no
  new test.

## Progress
- [x] Phase 1: `ws` 8.23.1 -> 8.23.2 (one lockfile entry); `npm ci` ok, `npm ls ws` 8.23.2 for happy-dom and puppeteer-core; doctor --audit clean; doctor exit 0; typecheck, lint and the pre-push tests pass.
