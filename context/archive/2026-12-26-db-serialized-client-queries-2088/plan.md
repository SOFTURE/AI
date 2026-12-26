# Plan: db-serialized-client-queries-2088

## Approach
New `src/serialized-queries.ts`: `serializeClientQueries(client)` replaces the client's `query` (once per client,
marked with a `Symbol.for` key) with one that starts a promise-form call only after the previous promise-form call on
that client has settled, in the order asked; an idle client is called straight through (same tick). Callback form,
submittables and invalid input pass untouched. `serializePoolQueries(pool)` adds an `acquire` listener that serializes
every client the pool hands out (once per pool). `createPostgresHandle` calls it, so `createDatabase`,
`getSharedDatabase`, `createProcessDatabase` and an app pool given to `createPostgresHandle` are all covered. Both
functions are exported from `@softure-ai/db` for a standalone `pg.Client` or a pool the app never hands over.

`@softure-ai/db/testing` gains `watchQueryOverlaps(Client)`: wraps `Client.prototype.query`, counts calls made while
the same client still has a promise-form call in flight, and collects pg's overlap deprecation from
`process.on("warning")`; `stop()` restores both. README (new "One statement at a time per connection" section and a
testing paragraph), CHANGELOG under `## Unreleased` (the version is set by whichever of #2088/#2093 releases).

## Decisions (auto)
- D1 Serialize on the client instance (an own `query` property), not on `pg.Client.prototype`: the package must not
  change clients it did not build, and the app's other pools stay as they are unless it opts in.
- D2 Overlap probe tracks its own in-flight count rather than pg internals (`_activeQuery`), so it keeps working on
  pg 9 and counts every overlap, not only the once-per-process warning.
- D3 No version bump in this PR: #2093 changes db in parallel; the last one to merge bumps and releases.

## Phase 1
- Red first: `tests/serialized-queries.test.ts` (fake client: order, idle passthrough, callback/submittable
  passthrough, rejection does not block, once per client; real Postgres: transaction and `pool.connect()` client with
  `Promise.all` show 0 overlaps on a `createDatabase` pool and more than 0 on a bare `pg.Pool`, pool reads still run
  on several connections; probe restores the prototype).
- Implement, export, README, CHANGELOG.
- Done when: db suite (with `SOFTURE_TEST_POSTGRES_URL`), typecheck, lint (incl. language gate), db build green.

## Risks and rollback
- A query that never settles now also holds the promise-form calls queued behind it, which pg's own queue did too.
  Rollback: revert the PR.

## Progress
- [x] Phase 1 (0373389): red first (`serializeClientQueries` and `watchQueryOverlaps` did not exist; a transaction
  with `Promise.all` overlapped), then green. `tests/serialized-queries.test.ts` 11 passed on a real Postgres 16
  (`SOFTURE_TEST_POSTGRES_URL`): 0 overlaps in a transaction and on a `pool.connect()` client, a bare `pg.Pool` shows 2
  overlaps and pg's deprecation, pool reads keep 3 backend pids. db suite 390 passed (1 skipped); typecheck, ESLint,
  language gate clean; db build green. No version bump (D3).
