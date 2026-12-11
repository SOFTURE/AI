---
change_id: db-pglite-0-6-peer
---

# Research

- The repository already tests `@softure-ai/db` on PGlite 0.6.1: the db devDependency is `^0.6.1` and the lockfile's
  root copy is 0.6.1 (`tools/deploy` also has `^0.6.1`). Only the published peer range lags behind.
- npm lists 0.6.0 to 0.6.3; 0.6.3 is the latest (2026-12-08).
- No other `@softure-ai/*` package peers on PGlite. `drizzle-orm` 0.45 accepts `>=0.2.0`.
- Release notes: 0.6.0 moves to PostgreSQL 19 (a 0.5 data directory does not open); 0.6.1 `syncToFs()` waits for a
  queued sync; 0.6.2 closes transaction handles at rollback start and checkpoints in `clone()` / `dumpDataDir()`. The
  package's tests cover `createTestDatabase`'s template and clone path (`testing-template`, `testing-reuse`).
