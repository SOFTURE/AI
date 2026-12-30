# Plan: security-minimatch-11-0-25

## Approach
One phase: raise the root override to `"minimatch": "^11.0.25"`, regenerate the lockfile with
`npm install --package-lock-only --ignore-scripts`, verify, and run the gates.

## Decisions (auto)
- D1 Raise the existing global override rather than add a scoped one: it already exists for the same package and
  every consumer takes 11.x.
- D2 Range `^11.0.25` (the advisory's fixed version), so later patches flow in; the lockfile resolves 11.0.31.
- D3 No release: only the root manifest and lockfile change; adopting apps resolve `minimatch` themselves.
- D4 `Closes #2155` in the pull request, as earlier lockfile alert fixes did (#1718); the workflow would close it too.

## Phase 1: override bump (test-after)
- Files: `package.json`, `package-lock.json`.
- Done when: the lockfile has one `minimatch` entry at >= 11.0.25; the diff touches only `minimatch`,
  `brace-expansion` and `@isaacs/nonrecursive-glob-match` (no flag-only changes); `npm ci` and `npm ls minimatch`
  are clean; `npm audit --package-lock-only` does not list `minimatch`; typecheck, lint (the ESLint run exercises
  every consumer), the repository tests and build pass; CI is green on the pull request.

## Progress
- [x] Phase 1 (5fddb7d): root override `"minimatch": "^11.0.25"`; lockfile `minimatch` 11.0.10 to 11.0.31,
  `brace-expansion` 5.0.12 to 5.1.6, `@isaacs/nonrecursive-glob-match` 1.1.0 to 1.1.14 (no other entry, no flag-only
  changes); `npm ci` clean, `npm ls minimatch` one copy, overridden; `npm audit --package-lock-only` 0
  vulnerabilities; typecheck, lint (ESLint over the whole tree plus the language gate), build pass;
  `vitest run tests/repo` 1201 tests passed (deploy-workflows needed `ssh-keygen` installed in the container).
