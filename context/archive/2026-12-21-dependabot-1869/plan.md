# Plan: dependabot-1869

## Approach

One phase on master: move the pin test to 0.67.1 first (red against the 0.67.0 manifest), then bump the manifest and
the lockfile's satori entry, and run marketing-kit's tests (the og render tests import and draw with satori).

## Decisions (auto)

- D1 Open a new pull request from the thread's session branch instead of pushing to Dependabot's branch: AGENTS.md
  (Dependabot pull requests) wants a red Dependabot PR carried by a change of its own. Dependabot's branch also
  predates the release in #1870, so its lockfile would roll back six workspace versions.
- D2 Keep the root `node_modules/satori` entry and move only its version, `resolved` and `integrity` to 0.67.1;
  `npm ci` and `npm install --package-lock-only --ignore-scripts` leave the lock unchanged afterwards.
- D3 Keep the exact pin (#254); the test follows the new version.
- D4 Release marketing-kit as a patch after the merge: its `dependencies` range moved. No other package depends on
  satori.

## Phase 1 (test-first)

- Files: `tools/marketing-kit/tests/satori-isolation.test.ts`, `tools/marketing-kit/package.json`,
  `package-lock.json`, `tools/marketing-kit/CHANGELOG.md` (`## Unreleased` entry).
- Done when: the pin test fails against 0.67.0 and passes against 0.67.1; `npm ci` succeeds and installs satori
  0.67.1 at the root; marketing-kit's tests, typecheck, lint (with the language gate) and build pass.

## Progress

#### Automated
- [x] Phase 1: pin test and bump to satori 0.67.1. — 20e9e55 (verified by agent: pin test red against 0.67.0
  (`expected '0.67.0' to be '0.67.1'`), green after the bump; `npm ci` exit 0 with satori 0.67.1 at the root and
  `npm install --package-lock-only --ignore-scripts` leaving the lock unchanged; marketing-kit tests 2317 passed,
  191 skipped; typecheck, lint with the language gate, build and `softure-skills doctor` exit 0)
