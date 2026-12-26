---
change_id: testing-bench-undo-jobs-memory-2084
verdict: approved
---

# Plan review

- Intent covered: the six proposal points map to phases 1 to 3 (journal and folders, proven writes with prepare/setup
  and collected failures, the job section, `rows`, the memory limit with its fallback, the phone menu). Scenarios,
  seeds and budget values stay in the app.
- Layering: no dependency on `jobs` or `db`; the journal speaks to any `query(text, params)` client, PGlite included,
  so the unit suite needs no Postgres server.
- Compatibility: `prepare` as a function and `benchWrites` without a journal keep 0.11.0 behaviour; new fields are
  optional; `Metric` gains a member (a widening).
- Safety: the journal refuses nothing new on its own, but runs only where `runBench` already accepted the database
  (`assertLocalPostgres`). Triggers and schema are dropped by `finish`; a killed run's journal is undone on the next open.
- Portability: cgroup code runs only on Linux with write access and is tested against a temporary directory;
  `npm test` holds on macOS.
- Risk: `session_replication_role` needs privileges; the error names the setting so the app knows why.

Verdict: approved.
