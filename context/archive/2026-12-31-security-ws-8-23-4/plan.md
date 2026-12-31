# Plan: security-ws-8-23-4

## Approach
One phase: `npm update ws --package-lock-only --ignore-scripts`, verify the diff and run the gates.

## Decisions (auto)
- D1 Refresh the lockfile entry instead of adding an override: both consumer ranges already accept 8.23.4, so the
  next lockfile refresh cannot fall back.
- D2 One change for both issues: the same package, lockfile and fixed version. The PR carries `Closes #2161` and
  `Closes #2162`; the security-alerts workflow closes them too once the alerts are fixed.
- D3 No release: only the root lockfile changes.

## Phase 1: lockfile bump (test-after)
- Files: `package-lock.json`.
- Done when: the lockfile has one `ws` entry at >= 8.23.4; the diff touches only that entry (no flag-only changes);
  `npm ci` and `npm ls ws` are clean; `npm audit --package-lock-only` does not list `ws`; typecheck, lint, the
  repository tests and build pass; CI is green on the pull request.

## Progress
- [x] Phase 1 (0722a9b): lockfile `ws` 8.23.2 to 8.23.4 (one entry, no flag-only changes); `npm ci` clean,
  `npm ls ws` one copy (happy-dom, puppeteer-core deduped); `npm audit --package-lock-only` 0 vulnerabilities;
  typecheck, lint (ESLint plus the language gate), build pass; `vitest run tests/repo` 1402 passed, 118 skipped.
