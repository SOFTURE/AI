# Plan: jobs-derived-results

Input: change.md, research.md. Draft written before #2046 merged; re-checked against its merged API before Phase 1.

## Goal
`@softure-ai/jobs/results` gives an app a database-backed second level for core's keyed result cache, reader marks
and the jobs that refresh and warm it, so derived results survive restarts and deploys without ever failing a request.

## Approach
One migration (`0013_create_derived_results.sql`) adds two tables to the `jobs` schema:

- `derived_results (owner_id text, build text, state text, part text, day date NULL, value bytea, written_at
  timestamptz)`, primary key `(owner_id, build, state, part)`, an index on `written_at` for the age prune. Length
  checks on the text columns.
- `result_readers (owner_id text, reader text, last_read_on date)`, primary key `(owner_id, reader)`, an index on
  `last_read_on`.

`src/results/` (Node only, not in `softure.workers`):

- `codec.ts`: `encodeResult(value)` = `deflateRaw(v8.serialize(value))`, `decodeResult(bytes)` returns a result value
  (`ok`/`err`), never throws.
- `store.ts`: `createDerivedResultStore({ db, build, logger?, onMiss?, clock? })`. `db` is a `Queryable` or a function
  returning one (so `instrumentation.ts` can pass the configured handle lazily); `build` is the app's fingerprint
  (`null` returns `null`: no store, the cache runs on memory alone). It returns the seam's `read`/`write` plus
  `flush()`. `read` is one SELECT; any failure → empty map + one `warn` (`derived_results.read_failed`, error label);
  a value that does not decode is left out (a miss; the next write overwrites it). `write` starts one upsert and
  returns at once; the promise is tracked, failures → `warn`; `flush()` awaits all tracked writes. A read that misses
  any asked part calls `onMiss({ ownerId, state })` once per state per process (bounded set, 10 000 states), and a
  throwing or rejecting `onMiss` is a `warn`, never the request's error. The stored build is `<build>:v8-<version>`.
- `readers.ts`: `markResultReader(ctx, { ownerId, reader })` (one upsert per owner, reader and day per process; failures
  → `warn` through the store's logger, never thrown), `listRecentResultOwners(ctx, { days = 7, limit = 200 })` (distinct
  owners by latest read, newest first).
- `refresh.ts`: `enqueueResultRefresh(ctx, { queue, ownerId, delaySeconds = 20 })` (dedup key
  `buildDedupKey(["results.refresh", ownerId])`, so a burst of misses is one job); `warmRecentResultOwners(ctx, { queue,
  days, limit, delaySeconds = 0 })` enqueues one refresh per recent owner and returns the count.
- `prune.ts`: `pruneDerivedResults(ctx, { build, maxAgeDays = 30, readerDays = 30 })` deletes rows of another build,
  rows whose `day` is before today (the clock in the app timezone), rows older than `maxAgeDays`, and reader marks older
  than `readerDays`; returns counts. `deleteDerivedResults(ctx, ownerId)` for the app's erase.
- `index.ts` exports these and `DERIVED_RESULT_TABLES = ["jobs.derived_results", "jobs.result_readers"]`.

Manifest `tables` gains the two tables; `module.json` follows; `package.json` gets the `./results` export.

Rejected: the store in `@softure-ai/db` (no module, no schema of its own); a new package (owner's decision); a manifest
field for derived data read by deploy and backup (three other packages; its own issue); an UNLOGGED table (pg_dump
still dumps it by default, and it would surprise a replica).

## Phase 1: Table, codec and store
**Discipline:** TDD. **Files:** `migrations/0013_create_derived_results.sql`, `src/schema.ts`, `src/results/codec.ts`,
`src/results/store.ts`, `src/results/index.ts`, `src/index.ts` (manifest tables), `module.json`, `package.json`,
`tests/results-store.test.ts`.
Tests: a write then a read returns `Map`, `Date`, `NaN`, `undefined`, `-0`, nested objects as written; a `null` value is
a hit; another owner, another build or another state never answers; an undecodable row is a miss and the next write
overwrites it; a broken database (closed handle) makes `read` an empty map and `write` resolve, each with one `warn`;
`flush()` waits for a slow write; `onMiss` fires once per state, not on a full hit, and its failure is a `warn`;
`build: null` returns null; one statement per read and per write (counting `Queryable` wrapper).
Done when: those tests pass, the jobs suite and the module/migration tests pass.

## Phase 2: Readers, refresh, prune
**Discipline:** TDD. **Files:** `src/results/readers.ts`, `refresh.ts`, `prune.ts`, `tests/results-refresh.test.ts`.
Tests: a mark writes one row per owner/reader/day and moves `last_read_on` forward only; recent owners within N days,
capped, newest first; refresh enqueues once per owner while one is pending (dedup); warm enqueues one per recent
owner; prune removes other builds, past days, rows past the age and old marks, and keeps the rest; delete by owner.
Done when: tests pass.

## Phase 3: Docs and release notes
**Files:** `modules/jobs/README.md` (section "Derived results": wiring with `createStateCache` in `instrumentation.ts`,
the refresh queue handler, the nightly warm schedule, deploy.json `excludeTableData`, erase), `CHANGELOG.md` under
Unreleased. Done when: typecheck, lint (with the language gate), jobs tests, build green.

## Risks and rollback
- Row size: a state is about 60 KB compressed; the age and build prunes bound the table. Rollback of the migration is in
  its header comment; the code is additive (revert the PR).
- `v8.serialize` across Node versions: the stored build carries the V8 version.

## Decisions (auto)
- D1 Everything in `@softure-ai/jobs` (`/results`), nothing in `@softure-ai/db` (research: db has no module or schema).
- D2 Backup exclusion by an exported constant and a README line; a manifest-level declaration read by deploy and
  backup is filed as its own issue.
- D3 Owner deletion is the app's call (`deleteDerivedResults`): the owner id is not always a user id.
- D4 `day` is a column for pruning only; the state key already carries the day when a result depends on it.
- D6 The store receives core's `StateAddress { key, owner?, day? }` (agreed with the #2046 thread): `owner` absent is
  the owner `""` (app-wide results), `day` fills the `day` column.
- D7 The store's types are declared in jobs (`DerivedResultAddress`, structurally core's `StateAddress`), so jobs keeps
  `@softure-ai/core` `^0.2.5` and does not wait for core 0.2.13; a test assigns the store to core's `StateCacheStore`.
- D5 Release as a jobs minor (no dependent package pins a range that 0.2.0 would break: checked at release).

## Progress

> `- [ ]` pending, `- [x]` done. A phase ends with ` — <commit sha>` on its done items. Never rename items.

### Phase 1: Table, codec and store

#### Automated
- [x] 1.1 Store tests (round trip, isolation, undecodable, failures, flush, onMiss, one statement) pass — 6c5a399
  (14 store tests plus a codec test; written with the code, phases 1 and 2 share one commit; the end-to-end test runs
  `createStateCache` of core 8196617 over the store across two cache instances: 1 computation)
- [x] 1.2 Jobs suite, typecheck, lint green — 6c5a399 (jobs + tests/repo: 1907 passed; tsc and ESLint clean)

### Phase 2: Readers, refresh, prune

#### Automated
- [x] 2.1 Reader, refresh, warm, prune and delete tests pass — 6c5a399 (13 tests)
- [x] 2.2 Jobs suite, typecheck, lint green — 6c5a399

### Phase 3: Docs and release notes

#### Automated
- [x] 3.1 README section and CHANGELOG entry; typecheck, lint, jobs tests, build green — a4789dd (`npm run build` exit 0, language gate clean)
