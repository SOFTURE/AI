# Research: jobs-enqueue-follow-up

- `enqueueJob` (`src/server/enqueue.ts`): with a `dedupKey` it inserts with `ON CONFLICT DO NOTHING` on the partial
  unique index `jobs_dedup_key_idx (queue, dedup_key) WHERE status IN ('pending','running')`, then reads the live job
  and answers it as a duplicate. A running job therefore swallows every later enqueue with its key.
- `runScheduleNow` (`src/server/schedules.ts`) solves the same problem for schedules: it reads the live runs, joins a
  pending one, otherwise picks the key (`schedule` / `schedule.next`) no running run holds; two running runs are
  joined.
- A job that fails with a retry goes back to `pending` with its key: joining it is safe (it runs again).
- `buildDedupKey(prefix, parts)` (`src/server/dedup-key.ts`) gives a follow-up key that always fits 200 characters.
- Tests: `tests/enqueue.test.ts` (PGlite; Postgres when `SOFTURE_TEST_POSTGRES_URL` is set), `claimJobs` puts a job
  in `running`, `completeJob` finishes it.
- Consumers: only callers that pass the new option change; README "Enqueue" table and CHANGELOG document options.
