# Research: billing-testing-micro-clocks

## Findings
- `modules/billing/src/testing/entitlement.ts`: `createTestEntitlement` builds an `EntitlementRecord` and upserts it
  with Drizzle (`insert … onConflictDoUpdate`); `setTestEntitlementState` derives a record from `now` and days and
  calls `createTestEntitlement` with `Date` values.
- `modules/billing/src/schema.ts`: `trial_ends_at timestamptz not null`, `paid_until timestamptz`, Drizzle `timestamp`
  in `date` mode, so a bound `Date` is serialised with three fractional digits at most.
- Drizzle accepts an `sql` fragment as an insert value and in `set`, so `sql\`${value}::timestamptz\`` binds the string
  as a parameter and lets Postgres parse all six digits.
- JavaScript's `Date` parses `2026-12-30T12:00:00.123456Z` and keeps `.123` (the extra digits are dropped), so the
  returned record can stay `Date`-typed as the issue suggests.
- Tests run on PGlite (`tests/support.ts`, `readRow` through `test.database.client`); a fresh test can read
  `to_char(trial_ends_at at time zone 'UTC', …US…)` to compare the stored value to the microsecond, independent of
  the session time zone.
- README §5 "Test fixtures" documents the helper's input; CHANGELOG has no `## Unreleased` yet.

## Risks
- A string without an offset would be read in the session time zone: rejected by validation.
- More than six fractional digits would be rounded by Postgres: rejected by validation.
