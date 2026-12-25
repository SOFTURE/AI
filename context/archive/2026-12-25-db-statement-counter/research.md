# Research: db-statement-counter

## The PGlite test database
- `createTestDatabase` (`foundation/db/src/testing.ts`) returns `{ db, client, close }`; `db.$client` is the same
  `PGlite`. `guardPoolInsideTransaction` already replaces `query`, `exec` and `transaction` on the instance.
- drizzle's PGlite session (`drizzle-orm/pglite/session.js`) sends every statement through `client.query(...)`, and a
  transaction through `client.transaction(async (tx) => ...)`, then queries `tx.query(...)` on the transaction's own
  object. Nested drizzle transactions are savepoints sent through `tx.query`. PGlite sends `BEGIN`/`COMMIT` itself,
  so they are not calls the code makes. `exec` (raw multi-statement text) is a third entry point.
- So wrapping `query`, `exec` and `transaction` on the instance, and `query`/`exec` on each transaction object, sees
  every statement; the guard keeps working underneath (we wrap the guarded functions and put them back).

## The node-postgres process
- Every pool query checks a client out and calls `Client.prototype.query`; a transaction's statements, `begin` and
  `commit` included, go to the client directly. Probe (PGlite behind a `net` server speaking the wire protocol
  through `execProtocolRaw`, real `pg` 8.23): one pool query + `begin`, `create`, `insert`, `commit` on a checked-out
  client counted 5 on the prototype.
- That probe also gives the tests a real server without a Postgres install.
- A standalone Next build keeps `pg` external: the instance the app uses is the one resolved from the server's working
  directory (`createRequire(<cwd>/package.json)`), as the issue's preload does.
- `@softure-ai/testing` already loads `pg` lazily for `createTestDatabaseClient` and keeps its types out of the
  declarations.

## Consumers
- #2051's benchmark runner needs: a cumulative count in its own process, the child's count over IPC (read before and
  after one request), and the preload exiting when its parent disconnects. Agreed with that thread.
