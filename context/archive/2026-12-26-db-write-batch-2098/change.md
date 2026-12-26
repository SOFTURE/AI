---
change_id: db-write-batch-2098
title: "db: writeBatch, many rows updated with a value each in one statement (issue #2098)"
status: archived
roadmap_item: null
issue: 2098
branch: claude/project-thread-ans4t5
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`@softure-ai/db` gains `writeBatch`, the write side of `readBatch`: many rows of one table updated, each with its own
values, in one `UPDATE ... FROM jsonb_to_recordset($1::jsonb)` statement per batch, so an app stops sending one
`UPDATE` per row and stops writing that SQL by hand. Closes #2098.

## Context
- Issue #2098 (`enhancement`, `pkg: db`), measured in an adopting app on db 0.1.21: 348 statements for one save.
- Sits next to `readBatch` (#2049, `src/batch.ts`) and the statement counter `countStatements` (#2050).

## Constraints
- One JSON parameter, so the statement is the same on node-postgres and PGlite.
- Values stored equal what a per-row drizzle `update().set()` stores, for every supported column type.
- Out of scope: batched deletes, inserts, upserts; `RETURNING` per row.
- Patch release (16 workspace packages depend on `^0.1.15`).

## Notes
- `frame` skipped: the issue names the problem, the SQL and the API.
