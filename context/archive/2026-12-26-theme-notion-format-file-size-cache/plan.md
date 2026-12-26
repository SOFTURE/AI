# Plan: theme-notion-format-file-size-cache

## Phase 1: cached formatters
Files: `themes/theme-notion/src/notion/format-file-size.ts`, `themes/theme-notion/tests/notion/Upload.test.tsx`,
`themes/theme-notion/CHANGELOG.md`, `themes/theme-notion/package.json` (version).

1. Test first: in the `formatFileSize` block, reset modules, spy on `Intl.NumberFormat`, import the module fresh,
   format 1,000 sizes spread over bytes..terabytes in `en` and `de`; expect the construction count to equal the
   distinct locale/unit pairs used (10) and the texts to equal those of a fresh `Intl.NumberFormat`. Red before the fix.
2. Implement: `FORMATTERS` map + `getFormatter(locale, unit)`; both branches use it. Output unchanged (existing
   tests stay green).
3. CHANGELOG entry and version bump (minor 0.69.0 is not needed: no API change, so patch 0.68.1).

## Decisions (auto)
- D1: patch bump 0.68.1, inside the PR (as with 0.68.0): no new API, only speed.
- D2: no eviction: keys are bounded by the app's locales times five units.
- D3: no Design System artifact update: no visual change.

## Done when
theme-notion tests, repository tests, typecheck, lint (incl. language gate), theme-notion build green.

## Risks and rollback
- None for output (same options, same formatter class). Rollback: revert the PR.

## Progress
- [x] Phase 1 (5892cd9): red first (1,000 constructions for 1,000 sizes, expected 10), then green. theme-notion +
  repository tests 3,058 + 319 (deploy-workflows, after installing openssh-client) passed; typecheck, ESLint,
  language gate clean; theme-notion build green. Version 0.68.1 in this change.
