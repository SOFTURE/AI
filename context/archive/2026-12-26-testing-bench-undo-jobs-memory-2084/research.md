---
change_id: testing-bench-undo-jobs-memory-2084
status: archived
---

# Research: undo journal, proven writes, jobs, rows, memory limit

## What exists (testing 0.11.0)

- `runBench` takes `snapshot()` (row counts) and `restore()`; it compares the counts once at the end. Each app writes
  its own restore.
- `benchWrites` calls `prepare()`, then `run()` per sample and keeps time and statements; it never reads the answer
  and never knows whether anything was written. The first failure throws and stops the section.
- `Measurement` has `coldMs`, `warmMs`, `ms`, `statements`, `bytes`; `Metric` the same names; the report one column each.
- `startBenchServer` spawns `node` (pinned with `taskset` when asked) as a detached group leader and reads `VmHWM`.
- `benchBrowser` taps `a[href=path]` (or `link`) on `startPath`; a link inside a closed phone menu sheet is not
  visible, so the tap waits and fails.
- `@softure-ai/jobs`: `runDueJobs(ctx, { handlers, logger })` returns `{ succeeded, retried, failed, cancelled?, stale }`;
  a throwing handler is logged through `logger.error("job handler threw", { error })`, other refusals through `warn`.
  `testing` must not depend on `jobs` (foundation below modules).

## Findings

- Row triggers `AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW` with `to_jsonb(OLD)`/`to_jsonb(NEW)` record every row
  change of a table; `jsonb_populate_record(null::schema.table, row)` turns a row back. Verified in PGlite (the
  package's dev dependency): plpgsql, `set_config('session_replication_role', 'replica', true)`, `pg_sequences`,
  `INSERT ... OVERRIDING SYSTEM VALUE` with generated columns left out.
- `session_replication_role = replica` disables user triggers (the journal's own and the app's) and FK checks, so an
  undo in reverse order cannot cascade or be recorded again. It needs a superuser or (PG 15+) a granted setting: a
  local benchmark database has it.
- One `SELECT bench_undo.undo()` runs as one transaction on any pool connection, so `SET LOCAL` holds for the whole
  replay without a dedicated client.
- An order-independent content hash: `md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY 1))` per table.
- cgroup v2: `/proc/self/cgroup` line `0::/path`; a child group under `/sys/fs/cgroup/path` with `memory.max`,
  `memory.swap.max`; peak `memory.peak` (5.19+), kills `memory.events` `oom_kill`. v1: `memory/<path>` with
  `memory.limit_in_bytes`, `memory.max_usage_in_bytes`, `memory.oom_control` `oom_kill`. A process joins by writing its
  pid to `cgroup.procs`; `sh -c 'echo $$ > procs; exec "$@"'` joins before the server allocates.
- In this container `/sys/fs/cgroup` may not be writable; the logic is tested against a temporary directory standing in
  for the cgroup root, and the fallback against a missing root.
