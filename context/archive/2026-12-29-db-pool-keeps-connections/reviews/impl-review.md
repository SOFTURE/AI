# Implementation review: db-pool-keeps-connections

Verdict: approved (auto).

- Matches the plan: `getPostgresPoolSettings` builds what `createDatabase` gives to `pg.Pool`; the two options are
  passed only when set, so a pool made without them is the one it was (`{ connectionString, max: 10 }`, asserted
  exactly).
- Correctness: the settings are checked before the driver is imported, so a wrong option fails without opening
  anything; `getSharedDatabase` and `createProcessDatabase` pass their options through unchanged. PGlite ignores
  the options, as it ignored `max`.
- Changed on purpose and in the changelog: a `max` that is not a whole number of at least 1 now throws (D3).
- Counts, not durations: the Postgres test asserts how many clients the pool holds after its idle time (1 with
  `min: 1`, 0 without).
- `min` needs pg 8.16; the peer range allows older ones, which ignore it. Said in the README and the changelog
  rather than raising the peer range in a patch release.
- No migration, no schema change; README ("Keeping connections") and CHANGELOG updated; version 0.1.25.
