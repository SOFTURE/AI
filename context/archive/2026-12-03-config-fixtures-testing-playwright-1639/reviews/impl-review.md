---
change_id: config-fixtures-testing-playwright-1639
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master efb6ab3).

- Phases 1 and 2 (4863ac6, one commit): `getFixturesPaths` restricts `test` from every `FIXTURES_BASE_MODULES` entry
  (`@playwright/test`, `@softure-ai/testing/playwright`) except `fixtures.module`; `fixtures.rules` is spread into
  `softure/fixtures-import` before the preset's own entry, and naming `no-restricted-imports` there throws a
  `TypeError`. README `fixtures` row and CHANGELOG `## Unreleased` with the migration.
- Six new tests: `test` from the testing module reported in e2e and integration files, `expect` allowed, the exempt
  file allowed, the testing module as the fixtures module allowed, extra rules applied in e2e and integration files
  (beside the black box rule) and not elsewhere, `no-restricted-imports` in `fixtures.rules` refused. Three were red
  before the change; the other three guard what must stay allowed.
- Extra rules also reach the exempt fixtures file; documented by the README ("the same files").
- Gates: `vitest tools/config/tests` 162 passed; eslint and tsc clean (pre-commit); `npm run build -w
  @softure-ai/config` ok; `npm run lint:language` clean.

Verdict: approved.
