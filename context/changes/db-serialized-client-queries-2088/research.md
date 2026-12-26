# Research: db-serialized-client-queries-2088

- `foundation/db/src/client.ts`: `createDatabase` builds the only `pg.Pool` in the package; `createPostgresHandle(pool)`
  wraps it (and an app's own pool) with drizzle. `getSharedDatabase`, `createProcessDatabase` and
  `getConfiguredDatabase` all end there.
- drizzle-orm 0.45 `node-postgres/session.js`: statements go through `client.query(config, params)` (promise form);
  a transaction on a pool takes `pool.connect()` and sends every statement, savepoints included, to that one client.
  So `Promise.all` inside `db.transaction` puts several queries on one busy client.
- pg 8.23.1 `lib/client.js` `query()`: pushes onto `_queryQueue` and prints `Calling client.query() when the client is
  already executing a query is deprecated...` when the queue is not empty (pg 9 throws). `_handleReadyForQuery`
  clears the active query and sets `readyForQuery` before the query's callback resolves its promise, so a call made in
  a `.then` of the previous one finds the client idle.
- pg-pool 3 `_acquireClient` emits `acquire` for every checkout (`pool.query` and `pool.connect()` alike) before the
  caller gets the client: one listener covers every client of the pool, including ones an app takes itself.
- `pool.query` calls `client.query(text, values, callback)` (callback form) on a client it holds alone: no overlap.
- `@softure-ai/testing/pg` counts statements on `pg.Client.prototype.query`; `@softure-ai/db/testing` already ships
  driver probes (`recordStatements`), so the overlap probe fits there and keeps one package in the release.
