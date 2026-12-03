---
change_id: config-fixtures-testing-playwright-1639
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (efb6ab3).

- Acceptance of #1639: a spec importing `test` from `@softure-ai/testing/playwright` is reported (phase 1 tests), and
  an app adds its own guards through `fixtures.rules` without replacing the preset's entry.
- Safety: an app whose fixtures module is the testing module itself is not locked out (the named module is skipped);
  the exempt file keeps the rule off; apps without `fixtures` see no change.
- Extra rules ride the fixtures object, so they reach integration files too (the black box object sets only
  `no-restricted-imports`); a test proves it.
- Semver: new option and a stricter rule for apps that opted into `fixtures`; release kind decided at release time.

Verdict: approved, no changes.
