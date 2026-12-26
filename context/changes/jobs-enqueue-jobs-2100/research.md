# Research: jobs-enqueue-jobs-2100

## Findings
- `enqueueJob` (`src/server/enqueue.ts`): checks the input, builds one row, then either a plain insert (no dedup key)
  or up to three rounds of `insert ... on conflict (queue, dedup_key) where dedup_key is not null and status in
  ('pending','running') do nothing returning` followed by a select of the live job when the insert wrote nothing.
- The partial unique index on `(queue, dedup_key)` ignores rows with a null key, so rows with and without a key can go
  into one multi-row insert with the same `onConflictDoNothing` target.
- `ON CONFLICT DO NOTHING` on a multi-row insert skips each conflicting row on its own and returns only the written
  ones. Two rows of one statement with the same key: the second conflicts with the first, so in-batch duplicates must be
  collapsed before the insert to know which entry owns the job.
- Ids are `bigserial`: within one insert `nextval` runs per row in `VALUES` order, so the returned ids of the rows
  without a key, sorted ascending, line up with those entries in input order (rows with a key are matched by
  `(queue, dedup_key)` instead).
- Queues carry no payload schema: the per-entry checks are those of `checkInput` (non-null payload, delays, keys,
  attempts, origin, owner). Pause and rate keys act when jobs are claimed, not at enqueue, so the batch stores the same
  columns and nothing else changes.
- `countStatements(test.database, run)` counts statements on the PGlite test database.
- Real-Postgres tests in other modules (`modules/billing/tests/postgres.ts`) create a database per test from
  `SOFTURE_TEST_POSTGRES_URL`, migrate it and drop it; CI sets the variable.
