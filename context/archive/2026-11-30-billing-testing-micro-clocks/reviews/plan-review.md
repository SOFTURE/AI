# Plan review: billing-testing-micro-clocks

Verdict: approve. Widening the two existing fields to `Date | string` meets the issue's acceptance with the smallest
API change and keeps every current caller compiling. Binding the string as a parameter with `::timestamptz` lets
Postgres keep all six digits, which a `Date` cannot carry. The validation closes the two silent failure modes (a
missing offset read in the session zone, a seventh digit rounded). Comparing through `to_char` in UTC makes the test
independent of PGlite's session zone and of the test runner's `TZ`. Leaving `setTestEntitlementState` alone is right:
its values are relative, and exact instants belong to `createTestEntitlement`. A minor fits a widened input.
