---
change_id: config-fixtures-testing-playwright-1639
---

# Research

## Facts

- `tools/config/src/eslint/index.ts`: `getFixturesPaths(fixtures)` returns one `no-restricted-imports` path,
  `@playwright/test` with `importNames: ["test"]`. `getTestImportConfigs` puts it in `softure/fixtures-import`
  (`fixtures.files`, default `e2e/**`, `integration/**`), repeats it in `softure/integration-black-box` (the last
  matching object sets a rule's options), and turns the rule off for `fixtures.exempt`.
- `foundation/testing/src/playwright/index.ts` exports `test` (Playwright's `test` extended with a per-test client
  address, `test.ts`) and re-exports Playwright's `expect`.
- ESLint flat config merges `rules` per rule id across matching objects: another rule id set in
  `softure/fixtures-import` survives the integration object, which sets only `no-restricted-imports`.
- `@softure-ai/config` does not depend on `@softure-ai/testing`; the module name is a string in the rule.

## Options

1. Restrict `test` from both modules, except the one named as `fixtures.module`; add `fixtures.rules` (extra rules for
   the same files), with `no-restricted-imports` refused there because the preset owns it.
2. Also restrict `expect`: forces every app's fixtures to re-export `expect`; the issue calls it optional.
3. Let apps pass extra `no-restricted-imports` paths merged into the entry: more surface than the issue needs.

Recommendation: option 1.
