# Plan: security-css-what-8-1-0

## Approach
One phase: add a scoped root override `css-select > css-what ^8.1.0`, regenerate the lockfile with
`npm install --package-lock-only`, verify, and run the gates.

## Decisions (auto)
- D1 Scoped override (`"css-select": { "css-what": "^8.1.0" }`) rather than a global one: only `css-select` asks for
  `css-what`, and the scope names why the override exists.
- D2 Range `^8.1.0` (the advisories' fixed version), so later patches flow in.
- D3 No release: no published package's dependency ranges change; adopting apps resolve `css-what` themselves.

## Phase 1: scoped override (test-after)
- Files: `package.json`, `package-lock.json`.
- Done when: the lockfile has one `css-what`, 8.1.0; the lockfile diff touches only the `css-what` entry and its
  requirer's resolution (no flag-only changes); `npm ls css-what` shows it overridden under `css-select`;
  `npm audit --package-lock-only` no longer lists `css-what`; the security and seo package tests pass; typecheck,
  lint and build pass; CI is green on the pull request.

## Progress
- [ ] Phase 1
