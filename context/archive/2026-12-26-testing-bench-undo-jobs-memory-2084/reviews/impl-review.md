---
change_id: testing-bench-undo-jobs-memory-2084
verdict: approved
---

# Implementation review

- Plan followed: the six points are in `journal.ts`, `sections.ts` (`benchWrites`), `jobs.ts`, `budgets.ts`/`report.ts`
  (`rows`), `memory-limit.ts`/`server.ts`/`run.ts` and `browser.ts` (`menu`), with README and CHANGELOG.
- Compatibility: a `benchWrites` without journal and without `check` runs exactly as in 0.11.0; the report gains a
  `rows` column (an existing report test updated to the new header).
- Correctness: undo is one plpgsql call, so `session_replication_role` holds for the whole replay on any pool
  connection; updates restore only changed columns (identity columns that never change are never written);
  generated columns are never written; tables without a primary key are matched by their whole row. Verified on PGlite
  and PostgreSQL 16 with a multi-connection pool.
- Clean-up: `runBench` finishes the journal in its clean-up (also after a failure or a signal), the server's control
  group is read and removed on `stop()`, and a killed run's journal is undone on the next open.
- Layering: no import of `@softure-ai/jobs` or `@softure-ai/db`; types are structural.
- Portability: control groups only where `/proc` and a writable hierarchy exist; tests use a temporary directory and
  guard `/proc` reads, so `npm test` holds on macOS.
- Known limit, documented: `TRUNCATE` is not journaled; `finish()` names the table.

Verdict: approved.
