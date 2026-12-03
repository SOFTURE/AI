---
change_id: config-fixtures-testing-playwright-1639
title: "config: the eslint fixtures rule also guards test from @softure-ai/testing/playwright (issue #1639)"
status: archived
roadmap_item: null
issue: 1639
branch: claude/project-thread-5smf8b
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent

Close [issue #1639](https://github.com/SOFTURE/AI/issues/1639): `createSoftureEslintConfig({ fixtures })` restricts
only `test` from `@playwright/test`. An app whose fixtures extend `test` from `@softure-ai/testing/playwright` (the
recommended base) gets no guard: a spec that imports `test` from that module bypasses the app's fixtures. An adopting
app wrote its own `no-restricted-imports` entry for both modules, replacing the preset's entry. The preset restricts
both modules, and takes extra rules for the same test files so an app adds its own guards without replacing the entry.

## Context

Labels: `pkg: config` (added with `status: in progress`). The rule lives in `tools/config/src/eslint/index.ts`
(`getFixturesPaths`, `getTestImportConfigs`); tests in `tools/config/tests/eslint.test.ts`. Related: #1640 (another
package).

## Constraints

- `expect` and every other export of both modules stay allowed.
- An app whose fixtures module is `@softure-ai/testing/playwright` itself keeps importing `test` from it.
- The fixtures module (`exempt`) still imports `test` from either module.
- No change for apps that do not pass `fixtures`.

## Notes

- Framing: skipped. The issue names the gap, the evidence and the proposal.
- Archived 2026-12-03: the fixtures rule restricts `test` from both base modules, `fixtures.rules` adds test-file
  rules; tests, README and CHANGELOG under Unreleased.

## Done
`createSoftureEslintConfig({ fixtures })` also restricts `test` from `@softure-ai/testing/playwright` (unless it is the
fixtures module), and `fixtures.rules` adds an app's own rules for the same test files without replacing the preset's
entry. Tests, README, CHANGELOG under `## Unreleased`; ships in the next `@softure-ai/config` release.
