# Implementation review: jobs-derived-results

Reviewed: commits 6c5a399 and a4789dd against plan.md, change.md and issue #2047; core's seam as merged in 8196617.

## Verdict
Approved. No finding blocks the merge.

## Against the plan
- Migration 0013, manifest `tables`, `module.json`, the `./results` export (not in `softure.workers`), codec, store,
  readers, refresh, prune and delete exist as planned; README §1, §3 "Derived results", §5 and §11 and the changelog
  describe them.
- Deviation: phases 1 and 2 landed in one commit with their tests written alongside the code instead of red first;
  every planned test exists and passes (28). Recorded on Progress.
- D7 added: the store's types are local and structural, so the jobs dependency range on core does not move.

## Correctness
- Owner isolation: every read names `owner_id`, `build` and `state` (primary key), tested for another owner, build and
  state, and for a missing owner (the owner `""`).
- Never fails a request: `read` catches the database and decode failures, `write` returns before any work and its task
  catches everything, `onMiss` runs after the read and its failure is caught; tested with a throwing database getter.
- One statement each way: counted with a proxy (1 select, 1 insert for 3 parts).
- Bounded memory: the miss set and the reader mark map drop their oldest entry past 10 000.
- `flush()` loops until no task is pending, so an `onMiss` started during a write is awaited too.

## Findings
- F1 (note): a read that fails at the database reports no miss, so no refresh is enqueued while the database is down;
  intended (the enqueue would fail the same way).
- F2 (note): `markResultReader`'s per-process memory is shared by every database in the process; only tests use more
  than one, and they reset it (`resetResultReaderMarks`).
- F3 (follow-up, filed): backups learn derived tables from the deploy config, not from the module: #2053.
