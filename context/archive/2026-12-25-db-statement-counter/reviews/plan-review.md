# Plan review: db-statement-counter

Verdict: approve.

- Every test the issue asks for is in Phase 1: transaction statements counted and listed, wrappers restored after a
  throw, a handle without a client throws, the pg counter counts `begin` and `commit`.
- The pg test runs against real `pg` and a real Postgres (PGlite over the wire), not a fake prototype, so it proves
  the issue's main lesson (count on the client, not the pool).
- D2 (cumulative) fits the benchmark consumer (#2051) and avoids cross-reader resets.
- Version: new exports only, minor for both unless a dependent's range breaks (checked at release).
