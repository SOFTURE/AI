---
change_id: metering-budget-lock-test
title: "metering: a real-Postgres test proves the budget lock"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-tsziva
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`reserveSpend` takes the provider's advisory lock (`lockProviderBudgets`) so that reservations started together
cannot all pass the same remaining budget. The only test of that runs on PGlite, which has one connection and runs
transactions one after the other, so it passes with the lock removed. The lock needs a test that fails without it.

## Context
- `src/server/spend.ts` `reserveSpend`: lock, read the stored limits, sum the period's charges, insert the reservation,
  all in one transaction. `src/server/limits.ts` `lockProviderBudgets` is `pg_advisory_xact_lock`.
- `tests/spend.test.ts` "lets only one of two reservations started together take the last of the budget" is the
  PGlite test.
- `modules/billing/tests/postgres.ts` and `lock-races.test.ts` already run lock tests on CI's postgres:16 service
  (`SOFTURE_TEST_POSTGRES_URL`, required when `CI` is set; skipped locally without it).
- `MAX_STEP_LENGTH`, `MAX_ACCOUNT_ID_LENGTH` and the `numeric(24, 8)` maximum are declared in `rates.ts`, `spend.ts`
  and `limits.ts` separately.

## Scope
- `tests/postgres.ts`: a migrated database of its own on the Postgres server, a pool with several connections, a
  blocker connection and a wait for lock waiters (the billing pattern).
- `tests/budget-lock.test.ts`: budget 60 with 30 spent; a blocker holds the provider's lock and a table lock that lets
  reads through but holds writes; 10 `reserveSpend(20)` start and all wait; after the blocker commits exactly one
  passes and the period's spend is 50. A second case: a `setBudgetLimit` waits for a reservation's lock.
- One module of shared input limits (`src/server/input-limits.ts`) used by `spend.ts`, `rates.ts` and `limits.ts`.
- CHANGELOG entry under `## Unreleased`.
- Out of scope: any change to the lock itself (it is correct; only its proof was missing).

## Decisions (auto)
- The blocker also takes `LOCK TABLE metering.charges IN EXCLUSIVE MODE`: reads pass, inserts wait. Without the
  advisory lock every reservation reads 30 spent and then waits on its insert, so all ten pass after the commit: the
  test is red on every run, not by chance. With the lock they queue on the advisory lock and only the first fits.
- No release of its own: the change adds tests and moves constants, with no behaviour an app can see. The CHANGELOG
  entry rides the next metering release.

## Notes
- research skipped: the lock, the PGlite test and the billing Postgres pattern were read in full before the plan;
  nothing outside the module is involved.
- frame skipped: the problem is a concrete gap in existing tests.
