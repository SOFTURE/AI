---
change_id: config-fixtures-testing-playwright-1639
status: archived
---

# Plan: the fixtures rule guards test from @softure-ai/testing/playwright (issue #1639)

Input: change.md, research.md. Complexity: small (one module, its tests, docs).

## Phase 1: restrict both modules, take extra rules (TDD)

Files: `tools/config/src/eslint/index.ts`, `tools/config/tests/eslint.test.ts`.

- Red tests first: with `fixtures`, `import { test } from "@softure-ai/testing/playwright"` in `e2e/**` and
  `integration/**` is reported; `expect` from it is not; the exempt fixtures file may import it; with
  `module: "@softure-ai/testing/playwright"` a spec imports `test` from it without a report; `fixtures.rules` applies an
  extra rule in e2e and integration files (next to the black box rule) and not elsewhere; `no-restricted-imports` in
  `fixtures.rules` throws.
- `getFixturesPaths` lists both modules (`FIXTURES_BASE_MODULES`), minus `fixtures.module`. `FixturesImport.rules`
  (`Linter.RulesRecord`) is spread into `softure/fixtures-import`.

## Phase 2: docs

`tools/config/README.md` (the `fixtures` row), `tools/config/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Option 1 of research; `expect` stays allowed.
- `fixtures.rules` with `no-restricted-imports` throws a `TypeError` naming the option, instead of silently losing the
  preset's entry.
- Release `@softure-ai/config` per the dependents' ranges (minor only if they hold).

## Progress

- [x] Phase 1: restrict both modules, extra rules, 4863ac6
- [x] Phase 2: README and CHANGELOG, 4863ac6 (same commit)
- [x] Implementation review: approved
