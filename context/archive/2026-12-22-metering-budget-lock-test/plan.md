# Plan: metering-budget-lock-test

## Approach
One phase, test first: the Postgres harness and the lock test, proven red with the lock call removed locally, then the
lock restored. The constants move in the same phase; the module's tests prove nothing changed.

## Phases
### Phase 1: the budget lock has a test that fails without it
- `tests/postgres.ts` (harness), `tests/budget-lock.test.ts` (10 parallel reservations behind a blocker; a limit change
  waiting on a reservation; "is configured in CI" guard).
- Red: run the new test against a local postgres:16 with `lockProviderBudgets` commented out in `reserveSpend`; record
  the failure. Green: with the lock.
- `src/server/input-limits.ts`; `spend.ts`, `rates.ts`, `limits.ts` import it.
- CHANGELOG `## Unreleased`.
- Done when: metering tests (PGlite and Postgres), the repository tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the budget lock has a test that fails without it (d330229; red with `lockProviderBudgets` removed: 10 of 10 reservations passed and the limit change never waited; green with it on postgres 16.16; metering + tests/repo 47 files passed, typecheck, eslint and the language gate green)
