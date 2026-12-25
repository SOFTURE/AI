# Plan: db-statement-counter

## Approach
- `foundation/db/src/testing/statement-log.ts`: `recordStatements(handle, run)` and `countStatements(handle, run)`,
  exported from `@softure-ai/db/testing` with `StatementLog`. The handle is a `TestDatabase` or its drizzle `db`
  (`$client`). Wraps `query`, `exec`, `transaction` on the PGlite instance and `query`/`exec` on each transaction's
  object; restores the instance in `finally`. Throws when the handle has no PGlite client, and when a recording on the
  same client is already running (two would restore each other's wrappers wrongly).
- `foundation/testing/src/pg/`: `statement-counter.ts` (`installStatementCounter`, `readProcessStatements`,
  `startStatementCountService`, constants) and `preload.ts` (the `node --import` side-effect module). New subpaths
  `./pg` and `./pg/preload`; `sideEffects` lists the preload.
- README sections in both packages, CHANGELOG entries under `## Unreleased`.

## Decisions (auto)
- D1 pg counter in `@softure-ai/testing` (it already has `pg` as an optional peer), the PGlite one in `db/testing`
  (the test database's owner): the issue's own split.
- D2 The pg count is cumulative, no reset: a reset would break a second reader in the same process; per request is
  the difference of two reads.
- D3 `installStatementCounter` patches a prototype once (one counter per `pg` instance), so two callers never count
  twice.
- D4 Statement texts are recorded for PGlite (the log is for asserting what ran); the pg counter keeps only a number
  (a server under a benchmark must not keep every statement).

## Phase 1 (tests first)
- db: `tests/testing-statement-log.test.ts`: plain statements, statements in a transaction (listed in both lists,
  transactions counted), nested savepoints, `exec`, wrappers restored after a throw, handle without a client throws,
  concurrent recording throws, count does not grow with the data (fixture).
- testing: `tests/pg-statement-counter.test.ts` against real `pg` and a PGlite wire bridge: pool query and a
  transaction counted with `begin`/`commit`; install twice counts once; the preload, bundled with esbuild from source,
  in a spawned child answers the count over IPC and exits when the parent disconnects.
- Done when: both package suites, typecheck, lint (language gate), build green.

## Risks and rollback
- PGlite or drizzle changing their call paths: the tests run against the installed versions. Rollback: revert the PR.

## Progress
