# Plan: security-css-what-8-1-0

## Approach
One phase: add a scoped root override `css-select > css-what ^8.1.0`, regenerate the lockfile with
`npm install --package-lock-only`, verify, and run the gates.

## Decisions (auto)
- D1 Scoped override (`"css-select": { "css-what": "^8.1.0" }`) rather than a global one: only `css-select` asks for
  `css-what`, and the scope names why the override exists.
- D2 Range `^8.1.0` (the advisories' fixed version), so later patches flow in.
- D4 The `css-what` lockfile entry is written from the registry's 8.1.0 metadata (version, `resolved`, `integrity`,
  `engines`): npm 10 and 11 keep an existing locked entry that the new override rejects (`npm install` reports
  "up to date" and `npm ls` calls it invalid), and deleting the entry makes them prune the whole `css-select` subtree.
  A follow-up `npm install --package-lock-only` leaves the edited lockfile unchanged.
- D3 No release: no published package's dependency ranges change; adopting apps resolve `css-what` themselves.

## Phase 1: scoped override (test-after)
- Files: `package.json`, `package-lock.json`.
- Done when: the lockfile has one `css-what`, 8.1.0; the lockfile diff touches only the `css-what` entry and its
  requirer's resolution (no flag-only changes); `npm ls css-what` shows it overridden under `css-select`;
  `npm audit --package-lock-only` no longer lists `css-what`; the security and seo package tests pass; typecheck,
  lint and build pass; CI is green on the pull request.

## Progress
- [x] Phase 1 (47735e5): scoped override `css-select > css-what ^8.1.0` in `package.json`; lockfile `css-what`
  6.2.2 to 8.1.0 (4 lines: version, `resolved`, `integrity`, `engines`), stable under `npm install --package-lock-only`;
  `npm ci` and `npm ls css-what` (8.1.0 overridden under `css-select`) clean; `npm audit --package-lock-only` 0
  vulnerabilities; `vitest run modules/security modules/seo` 34 files, 580 tests passed; typecheck, lint, build pass.
  CommonJS check: `node-html-parser` 9.0.15 with the override answers eight selector kinds the same as with 6.2.2.
