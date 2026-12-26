---
change_id: files-find-save-files-2113
title: "files: findFiles and saveFiles, several files per statement and per transaction (issue #2113)"
status: archived
roadmap_item: null
issue: 2113
branch: claude/project-thread-ie0s4p
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`@softure-ai/files/server` gains `findFiles(ctx, ids, options?)`, the live files among `ids` read in one statement as a
`Map` by id, and `saveFiles(ctx, inputs)`, several files of one owner stored in one transaction with one advisory lock,
one dedupe read and one quota check for their total: all stored or none, answered in the order given. A job that reads
or stores many files stops paying statements per file. Closes #2113.

## Context
- Issue #2113 (`enhancement`, `pkg: files`), measured in an adopting app: per-clip `findFile` reads and three
  `saveFile` calls of 7 statements each dominate a job's statement budget.
- `findFile` / `findLiveRow` live in `modules/files/src/server/files.ts`, `saveFile` in `src/server/save.ts`; the
  statement counter is `countStatements` (`@softure-ai/db/testing`, #2050).

## Constraints
- `findFiles` follows `findFile`'s rule (live only, `ownerId` filter, a non-uuid reads as missing); no id sends nothing.
- `saveFiles` keeps `saveFile`'s rules per file (validation, size cap, quota, dedupe answering the stored row, storage
  floor) and leaves no bytes and no row behind a refused or failed batch.
- Out of scope: batch writes in db (#2098), batch enqueue in jobs (#2100), batch `restoreFile`.
- Patch release 0.14.5 (crawler depends on `^0.14.1`).

## Notes
- `frame` skipped: the issue names the problem, the API and the tests.
