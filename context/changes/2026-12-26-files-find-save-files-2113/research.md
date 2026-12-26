# Research: files-find-save-files-2113

## Findings
- `findLiveRow` checks the id against `UUID_PATTERN` (a non-uuid reads as missing without a statement), then selects
  by `id`, `isLive(now)` and an optional `ownerId`. A batch is the same select with `inArray(files.id, ids)`; Postgres
  bind parameters cap one statement at 65,535 values, so a bounded batch keeps the statement valid.
- `saveFile` sends: a quota read before streaming (only with `quotaBytesPerOwner`), then in one transaction the
  advisory lock, the dedupe lookup (only with `dedupe`), the quota read again (only with a quota) and the insert.
  PGlite opens transactions itself, so `countStatements` does not count `BEGIN`/`COMMIT`; node-postgres does.
- The blob is written before the row, under a fresh uuid key; every refusal after the write deletes the blob.
- Dedupe is per owner and content hash among live files; `limit 1` without an order. A batch lookup with
  `sha256 in (...)` returns at most one row per hash once ordered and reduced in code.
- With dedupe on, two copies of the same content within one batch should answer one row, as two sequential
  `saveFile` calls would (the second finds the first).
- The ids are made in code (`randomUUID`), so the rows a multi-row insert returns are matched by id, not by order.
- Both drivers (PGlite in tests, node-postgres in apps) take a multi-row `insert ... values ... returning`.
