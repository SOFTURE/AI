# Research: db-pool-keeps-connections

- `createDatabase` (`src/client.ts`) builds `new pg.Pool({ connectionString, max })`; `CreateDatabaseOptions` has
  `max` only. `getSharedDatabase(url, options)` and `createProcessDatabase` pass the options through;
  `getConfiguredDatabase` calls `getSharedDatabase(database.url)` without options, and `withRequestDatabase` opens
  its own `max: 1` pool per request (Workers) and closes it: neither changes.
- pg-pool: `idleTimeoutMillis` (default 10 000; 0 never times a client out) and `min` (default 0, pg 8.16.0,
  pg-pool 3.10: the idle timer removes a client only while the pool holds more than `min`). The repository runs
  pg 8.23.1. pg-pool takes a `min` above `max`, a fraction or a negative number silently.
- How an app passes the options to the modules' handle without a config change: `database.handle: () =>
  getSharedDatabase(url, options)`. `getSharedDatabase` keeps one handle per URL on `globalThis`, which is what
  `database.handle` asks for, and works for `pglite://` too (the options are ignored there).
- Tests: `tests/client.test.ts` has the Postgres-gated test (`SOFTURE_TEST_POSTGRES_URL`); `pool.totalCount` is the
  count of open clients.
