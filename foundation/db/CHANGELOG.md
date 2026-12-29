# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/db`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`db@x.y.z`).

## Unreleased

- `createDatabase(url, { idleTimeoutMillis, min })`, and so `getSharedDatabase` and `createProcessDatabase`: how long
  the Postgres pool keeps an idle connection (node-postgres' default stays 10 000 ms; `0` never closes one) and how
  many stay open however long they are idle (`min`, pg 8.16 or newer). An app whose requests come more than ten
  seconds apart stops opening its connections again for each of them: README, "Keeping connections". Without the
  options the pool is the one it was. Exports `getPostgresPoolSettings` and the type `PostgresPoolSettings`.
- `createDatabase` refuses a `max` that is not a whole number of at least 1, a negative `idleTimeoutMillis` and a
  `min` outside 0 to `max`, naming the option and the value (a `max` of 0 used to make a pool that never answers).

## 0.1.24

- `writeBatch(database, table, { key, set, rows, where?, batchSize? })` updates many rows, each with its own values, in
  one `update ... from jsonb_to_recordset($1::jsonb)` statement per batch of `batchSize` rows (default 500), the write
  side of `readBatch` (#2098). Values are cast to each column's SQL type, so they land as a per-row `update().set()`
  stores them; an empty `rows` sends nothing; answers the number of rows written. Exports `writeBatch`,
  `DEFAULT_WRITE_BATCH_SIZE` and the type `WriteBatchOptions`.

## 0.1.23

- Every client of a pool built by `createDatabase` or wrapped by `createPostgresHandle` runs one statement at a time:
  a promise-form `query` waits until the previous one on that client has settled, in the order asked (#2088).
  `Promise.all` inside `db.transaction(...)` or on a `pool.connect()` client no longer overlaps on one connection,
  which pg 8 deprecates and pg 9 refuses. Statements on the wire are unchanged; reads on the pool stay parallel.
  New exports `serializeClientQueries` and `serializePoolQueries` for a client or pool the app builds itself, and
  `watchQueryOverlaps(pg.Client)` with `QUERY_OVERLAP_WARNING` in `@softure-ai/db/testing`.
- A joined database sends the selects asked in the same turn of the event loop as one statement, with no reader
  rewritten (#2093): `withRequestDatabase({ joinReads: true })`, or `createJoinedDatabase(handle)` per render on Node,
  over `createJoiningPool(pool)`. Each read gets the rows, or the error, its own statement gives, through the caller's
  own type parsers; transactions and dedicated clients are never joined. Off by default. Exports `createJoinedDatabase`,
  `createJoinedPostgresDatabase`, `createJoiningPool`, `MAX_JOINED_READS`, `MAX_JOINED_ROWS`, `MAX_JOINED_VALUES` and
  the type `JoiningOptions`, also from `@softure-ai/db/request`.
  - Migrate: an app's own copy of such a wrapper can go.

## 0.1.22

- `createRequestScope(cache)` in `@softure-ai/db/request-scope` makes a `findRequestScope` from the `cache` an app
  imports in its own server code. Use it on a build that keeps `@softure-ai/db` external (`withDatabaseBuild` with
  `host: "vps"`): there the package's `react` is the client build, so the package's own `findRequestScope()` was
  always `null` (#2083). That finder now warns once when it runs on React's client build in a Next.js server.

## 0.1.21

- `migrate` marks the derived tables of the enabled modules (manifest `derivedTables`, `@softure-ai/core`) with the
  table comment `softure:derived` (`DERIVED_TABLE_COMMENT`) at the end of every run, and clears it from a table no
  longer derived, so backups leave their rows out with no deploy.json line (#2053). New problem
  `db.derived_mark_failed`.

## 0.1.20

- `readBatch(database, { key: batchPart(fields, query), … })` runs several independent drizzle selects as one
  statement: one round trip and one snapshot, each part's rows decoded with drizzle's own decoders and typed by its
  query (#2049). Works on node-postgres and PGlite, inside a transaction too; numeric, bigint and date/time columns
  decode exactly as in a plain select. Exports `batchPart`, `readBatch` and the types `BatchField`, `BatchPart`,
  `BatchResult`.
- `@softure-ai/db/request-scope`: `findRequestScope()` returns one `Map` per React server render and `null` outside
  a render (#2049). `react` (`^19.0.0`) is a new optional peer, needed only by this entry.
- `recordStatements(database, run)` and `countStatements(database, run)` (`@softure-ai/db/testing`) record the SQL
  statements `run` sends through a test database: every statement in order, the ones on a transaction's own
  connection, and how many transactions were opened (#2050). The count is taken on the PGlite client, so a
  transaction's statements are not missed; a handle without a client throws instead of counting zero.
  - Migrate: an app's own statement counter for the test database can go.

## 0.1.19

- `createTemplateSetup(modules, options?)` (`@softure-ai/db/testing`) returns a Vitest `globalSetup` function that
  builds and stores a module set's test template in the main process, before any worker starts, so the first test
  files no longer migrate it in parallel inside their hooks and run past the 10 s `hookTimeout` (#1756). It gives the
  run its template folder as `@softure-ai/db/testing/global-setup` does; options as in `createTestDatabase` (`app`,
  `templateKey`, `extensions`). Nothing changes without it.
  - Migrate: replace a workaround setup that calls `createTestDatabase` once with
    `export default createTemplateSetup(modules, { app })` in a setup file listed in `globalSetup`.

## 0.1.18

- The optional peer `@electric-sql/pglite` admits PGlite 0.6 (`^0.5.0 || ^0.6.0`), so an app can move to 0.6
  without `ERESOLVE`. The package is tested on 0.6.3. PGlite 0.6 runs PostgreSQL 19: a `pglite://<dir>` folder created
  under 0.5 does not open under 0.6; delete it and migrate again (README, "3. Configuration").

## 0.1.17

- `createTestDatabase(modules, { extensions })` loads PGlite extensions (e.g. `vector` from
  `@electric-sql/pglite-pgvector`, `pg_trgm` and `unaccent` from `@electric-sql/pglite/contrib/*`) into the template and
  every copy, so a module or app migration with `CREATE EXTENSION` runs in unit tests. The template is kept per set of
  extension names. Without the option nothing changes.

## 0.1.16

- **`@softure-ai/db/next-config`** (runtime-providers RP-10): `withDatabaseBuild(nextConfig, { host })` writes what
  the database layer needs into `next.config` per host. `vps` keeps `@softure-ai/db` and `pg` external, as before;
  `cloudflare` bundles everything, swaps PGlite for a stand-in that refuses with a clear message, gives `pg` its Workers
  socket and routes `cloudflare:sockets` through `registerCloudflareSockets(connect)`, which the Worker entry calls.
  Node-only (it runs in `next.config.ts`), so it is not a Workers entry.
- `withRequestDatabase` keeps the request handle open until a streamed response body ends (or the client cancels it)
  and until every promise passed to the scope's `waitUntil` has settled, so server rendering that streams after the
  handler returns, and `after()` work, still reach the database. `run` now receives the scope (`{ waitUntil }`).
  - Migrate: in `worker.ts`, call `registerCloudflareSockets(connect)` (from `cloudflare:sockets`) and pass the
    scope's `waitUntil` to OpenNext's handler (`softure-deploy init --host=cloudflare` writes both); in
    `next.config.ts`, wrap the config in `withDatabaseBuild` and drop hand-written PGlite aliases.

## 0.1.15

- `withRequestDatabase({ url, waitUntil?, max? }, run)` and the Workers-safe entry `@softure-ai/db/request`
  (runtime-providers RP-2): on Cloudflare Workers the database is scoped to one request (a pool of one on the
  Hyperdrive URL, opened on the first query, closed after `run` settles, through `waitUntil` when given), and
  `getConfiguredDatabase` answers it inside the scope, so module adapters work unchanged. Outside a scope on Workers
  `getConfiguredDatabase` and `getSharedDatabase` refuse with a message naming `withRequestDatabase`; PGlite in a scope
  is refused. Also exported: `getRequestDatabase`, `isWorkersRuntime`.
  - Migrate: nothing on Node. A Worker wraps its fetch handler (README §3, "Running on Cloudflare Workers").

## 0.1.14

- `createTestDatabase`: a query on the database's `db` or `client` made from inside one of its open transactions
  rejects at once with `PoolInsideTransactionError` (exported from `@softure-ai/db/testing`) instead of hanging until
  the test timeout: PGlite has one connection, so the call could never run (#785). Pass the transaction's `db`
  instead. Concurrent work outside the transaction's callback still waits and runs after it.

## 0.1.13

- `@softure-ai/db/testing/global-setup`, a Vitest `globalSetup` module: each module set is migrated once per run
  instead of once per test file (#641). The template is written to a folder the setup creates and removes
  (`SOFTURE_DB_TEST_TEMPLATES`), named by a hash of the module migration files, the drizzle folders' files and the
  baseline; every other file and worker loads it from disk. An app hook other than `drizzleAppMigrations` needs the
  new `templateKey` option to be shared; without it, its template stays per file as before.
- `createTestDatabase(modules, { reuse: true })`: `close()` returns the database to a pool and the next call gets it
  back reset to the template (rows, seed rows and ledgers, sequences, session state) in milliseconds instead of a new
  copy (~0.5 s). A database whose schema a test changed is replaced by a fresh copy.
- Without the setup and without `reuse`, nothing changes.

## 0.1.12

- `drizzleAppMigrations(folder, { migrationsTable, migrationsSchema })` names the drizzle ledger the folder uses
  (default `drizzle.__drizzle_migrations`, as before) (#534). Drizzle applies only files newer than the newest row of
  its ledger, so an `after` folder sharing the `before` folder's ledger skipped every file older than the newest
  `before` file on a fresh database, without an error. The README example now gives the `after` folder its own ledger.
- `migrate`, `planMigrations` (`--plan`) and `createTestDatabase` refuse `before` and `after` `drizzleAppMigrations`
  hooks on one ledger with the new problem `db.app_migrations_shared_ledger`, before anything runs. An app already
  running such an `after` folder: create the new ledger table in production and copy the `after` files' rows into it
  (matched by `hash`) before the first run on this version, or drizzle applies those files again.

## 0.1.11

- `createTestDatabase()` and `createPgliteHandle()` resolve only once PGlite is ready, so `close()` resolves on a
  database that was never queried (#523). Before, with PGlite 0.5.10, an `afterEach(close)` after a test that did not
  touch the database hung until the hook timed out. Nothing to migrate.

## 0.1.10

- `Queryable` is drizzle's driver-neutral `PgDatabase` base instead of a union of both drivers' databases and
  transactions, so `update(...).returning({ ...columns })` and `delete(...).returning({ ...columns })` type-check on
  it (#475). An app can drop a local cast to `PgDatabase<PgQueryResultHKT>` added for this.
- `execute()` on a `Queryable` resolves to the new `QueryableResult`: `rows`, `rowCount`, `command` and `fields`, the
  same fields the former union exposed, so code reading them compiles unchanged. New exported types:
  `QueryableResult`, `QueryableResultHKT`. Nothing to migrate.

## 0.1.9

- The `@softure-ai/core` range also accepts 0.2.0, so an app can install core 0.2.0 next to this version.

## 0.1.8

- `createProcessDatabase(url, { globalKey })` keeps the open database on `globalThis`, so a module `next dev`
  re-evaluates finds it; `closeProcessDatabases()` closes every process database, for tests (#404).
- `@softure-ai/db/testing`: `expectEntriesOpenDatabase({ entries, clientModule, opens })` and
  `findEntriesReachingDatabase(...)`, an entry-point guard over esbuild's import graph (`esbuild` is an optional
  peer) (#404).
- `drizzleAppMigrations(folder)`: an app migration hook running drizzle's migrator for the handle's driver (#404).
- `queryDatabase(handle, text, values)` and `openRawDatabase(url)`: parameterized raw SQL for scripts on either
  driver (#404).

## 0.1.7

- `createProcessDatabase(url, { schema, max })` returns `{ db, open, close, withDatabase, isOpen }`: a module-level,
  synchronous `db` over the process-wide handle for the URL. A query before `open()` throws `Database is not open`;
  `withDatabase(main)` opens, runs and closes for a script. `url` may be a function, read on `open()` (#313).
- `findDriverError(error)` (`{ code, constraint, message }` of the Postgres error under drizzle's wrapper) and
  `isConstraintViolation(error, { code, constraint })`, so apps and modules stop copying them (#313).
- `closeSharedDatabase(url)` closes and forgets one shared handle.

## 0.1.6

- One database handle per process: `getConfiguredDatabase` opens the config's `database.handle` or URL once, and modules, health route and commands share it.
- App migrations run around module migrations (`before` and `after` hooks).
- Adoption: app baselines, `--adopt <module>@<version> --through <n>`, dependencies adopted first, and modules whose SQL references app tables (stub tables).
- **Breaking:** `pg` and `@electric-sql/pglite` are optional peer dependencies, no longer dependencies. An app installs
  the driver its `DATABASE_URL` uses and lists `"@softure-ai/db"` and that driver in `serverExternalPackages`
  ([README §2](README.md#2-installation)); a URL whose driver is missing fails with a message naming the package.
- A migrate bundle keeps drizzle's driver adapters external (`--external:drizzle-orm/pglite`,
  `--external:drizzle-orm/node-postgres`).
