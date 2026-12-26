# Plan: jobs-enqueue-jobs-2100

## Approach
In `src/server/enqueue.ts`, exported from `@softure-ai/jobs/server`:
`enqueueJobs(ctx, inputs: readonly EnqueueJobInput[]): Promise<EnqueuedJob[]>`.
- Refuses more than 500 entries; checks every entry first (unknown queue and every `checkInput` rule), the error naming
  the entry index and queue; nothing is written when one fails. Empty input sends nothing and answers `[]`.
- Builds each row exactly as `enqueueJob` does (shared `buildJobRow`), one `now` for the batch.
- Collapses entries with the same queue and dedup key onto the first of them; later ones answer the same id with
  `isDuplicate: true`, as repeated single calls would.
- Round: one multi-row insert with the dedup `onConflictDoNothing`, returning `id, queue, dedup_key`; keyed rows are
  matched by `(queue, dedup_key)`, unkeyed rows by ascending id in input order. Keyed entries the insert skipped are
  read in one select of live jobs (`queue in (...) and dedup_key in (...)`, matched by pair) and answer
  `isDuplicate: true`. A key whose live job finished in between goes into the next round (at most 3 rounds, as
  `enqueueJob`).
- `enqueueJob` keeps its behaviour; its checks become shared with a label parameter.
- README section next to `enqueueJob`; CHANGELOG `## 0.1.27`; version bump in the same PR.

## Decisions (auto)
- D1 Version 0.1.27: the issue names 0.1.26, which is already on npm (#2053).
- D2 Insert first, read only on conflict (as `enqueueJob`): a batch of new jobs is one statement.
- D3 One read for all queues of the batch (pairs matched in code) instead of one per queue: fewer statements, the
  over-read is bounded by the batch.
- D4 No payload schema exists per queue; "payload check" means the existing `checkInput` rules, applied to every
  entry before the insert.
- D5 Batch limit 500 (`MAX_ENQUEUE_BATCH`), refused with a `RangeError`, not split: the caller owns the transaction size.

## Phase 1
- Red first: `tests/enqueue-batch.test.ts` on PGlite: the batch stores the same `jobs.jobs` rows as one-by-one calls
  (ids aside); answers keep input order; dedup inside a batch and against a live job, a finished job frees its key;
  transaction commit and rollback; refusals name the entry and write nothing; `countStatements` 1 for a batch of new
  jobs of any size, 2 when some keys are live, 0 for empty input and refusals. A Postgres variant of the equality and
  dedup test runs when `SOFTURE_TEST_POSTGRES_URL` is set (required in CI).
- Implement, export, README, CHANGELOG, version bump.
- Done when: jobs tests (PGlite and local Postgres 16), typecheck, lint, language gate and jobs build green.

## Risks and rollback
- The ascending-id match relies on `nextval` running in `VALUES` order inside one statement; the equality test on
  both drivers covers it. Rollback: revert the PR.

## Progress
- [x] Phase 1 (2c3461d, bump c0ceb62): red first (`enqueueJobs` did not exist, 10 failed), then green.
  `tests/enqueue-batch.test.ts` 11 passed on PGlite and a real Postgres 16 (`SOFTURE_TEST_POSTGRES_URL`): a mixed
  batch stores the same `jobs.jobs` rows and answers as one call per entry (also inside a transaction with a live key
  on Postgres); dedup inside the batch, against a live job, and a finished job freeing its key; commit and rollback;
  `countStatements` 1 for 3 and 500 new jobs, 2 with taken keys (203 and 500 entries), 0 for empty input and every
  refusal. jobs suite 522 passed on both drivers; typecheck, ESLint, language gate clean; jobs build green.
