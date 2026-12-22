# Implementation review: metering-budget-lock-test

Verdict: approve. `tests/budget-lock.test.ts` runs on its own migrated Postgres database with a 14-connection pool. A
blocker holds the provider's advisory lock and an EXCLUSIVE lock on `metering.charges`, so with the lock in
`reserveSpend` the ten reservations queue and exactly one fits (spend 50, remaining 10); with it removed all ten read
30 spent first and all pass, so the test is red on every run. The limit-change case fails by timeout when
`setBudgetLimit` takes no lock. Both were run red, then green, on postgres 16. CI already provides the server and the
`CI` guard fails a missing one. Moving `MAX_AMOUNT`, `MAX_STEP_LENGTH` and `MAX_ACCOUNT_ID_LENGTH` into
`input-limits.ts` keeps every value and message; the input tests pass unchanged. No exported API changes, so no
release; the CHANGELOG entry sits under Unreleased.
