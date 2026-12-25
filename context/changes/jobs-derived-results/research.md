# Research: jobs-derived-results

Input: change.md, issue #2047, issue #2046 (the seam), the jobs and db packages on master `e6cfdf5`.

## Where the store can live
- `@softure-ai/db` (`foundation/db`) is the client and the per-module migrator. It defines no module, owns no schema
  and ships no migrations of its own: a table there would need a module definition that the package does not have.
- `@softure-ai/jobs` (`modules/jobs`) is a module with `dbSchema: "jobs"`, twelve forward-only migrations
  (`migrations/0001`–`0012`, each with a rollback comment), a Drizzle view in `src/schema.ts`, an owner id on jobs,
  dedup keys (`buildDedupKey`), schedules and a logger seam (`JobsLogger`, `consoleJobsLogger`, `errorLogLabel`).
  The refresh half of the issue (enqueue on a miss, a nightly warm) is jobs' job anyway.
- A new package would be a new product decision (the owner's). Conclusion: both halves in `@softure-ai/jobs`, as a new
  export `@softure-ai/jobs/results`; the issue allows "split as the packages see fit".

## Runtime
- `package.json` → `softure.workers` lists the jobs exports that must run on Cloudflare Workers;
  `tests/repo/workers-entries.ts` walks them and allows only `nodejs_compat` builtins. `node:v8` is not among them, so
  the new export stays out of that list (Node only), like `./worker` and `./testing` today.
- `v8.serialize` keeps a `Map`, a `Set`, a `Date`, `NaN`, `-0`, `undefined` and `bigint`; it is what a worker boundary
  applies. `zlib.deflateRaw`/`inflateRaw` (promisified) compress it; the issue measured about 60 KB per state.
- `v8.serialize` output depends on the V8 serializer version: values written by another V8 may not decode. The build
  fingerprint is the app's, and the reference mixes the V8 version into it. The store mixes it into the stored build
  itself, so an app that forgets gets a miss after a Node upgrade, never a wrong decode.

## Database shape
- Drizzle `customType` for `bytea` exists in billing (`xid8`); PGlite returns `bytea` as `Uint8Array`, `pg` as
  `Buffer` (a `Uint8Array`). `date` columns use `{ mode: "string" }` (mailing).
- One statement per read: `SELECT part, value FROM jobs.derived_results WHERE owner_id = $1 AND build = $2 AND
  state = $3 AND part = ANY($4)`. One statement per write: a multi-row `INSERT … ON CONFLICT (owner_id, build, state,
  part) DO UPDATE SET value = excluded.value, day = excluded.day, written_at = excluded.written_at`.
- Reader marks: `INSERT … ON CONFLICT (owner_id, reader) DO UPDATE SET last_read_on = excluded.last_read_on WHERE
  result_readers.last_read_on < excluded.last_read_on`; an in-process set per day skips repeated marks.

## Backups and privacy
- Backups leave out the rows of tables listed in deploy.json `database.excludeTableData` (tools/deploy
  `verify/schema.ts`, `db/backup.ts`; backup's offsite dump). Nothing reads a module manifest for it, and the manifest
  schema (`foundation/core/src/manifest.ts`) has no field for derived data. A manifest field read by deploy and backup
  is a change across three other packages: out of this change, filed as its own issue. Here: the module exports the
  table names (`DERIVED_RESULT_TABLES`) and the README gives the deploy.json line.
- Privacy: the jobs manifest has `privacy: { exports: false, deletes: false }`, so the rows are not exported already.
  The owner id is the app's (an account, not always a user), so the module cannot delete by user id itself; it offers
  `deleteDerivedResults(ctx, ownerId)` for the app's own erase, and every prune bounds what stays (old builds, past
  days, a maximum age).

## The seam (#2046, open)
- Proposed: `store?: { read(state, parts): Promise<ReadonlyMap<string, unknown>>; write(state, entries):
  Promise<void> }`, one call per request each way; an absent part is a miss, a present `null` is a hit. The store must
  see an owner on every call; asked the #2046 thread (2026-12-25) to let the state carry `{ key, owner, day }`. The
  final shape is checked after its merge and the adapter follows it.

## Tests available
- `@softure-ai/db/testing` `createTestDatabase(config.modules)` migrates PGlite per test (`modules/jobs/tests/support.ts`).
- `createTestClock` for days; a fake logger collects warn lines.
