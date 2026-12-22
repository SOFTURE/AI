---
change_id: crawler-reparse-keeps-queued-refresh
title: "crawler: a re-parse leaves a task that changed while its page was parsed"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-t0086d
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review (#1876) found that `reparseSource` writes its verdict by task id only, after awaiting the parser. When
`enqueueCrawl({ refresh: true })` sets the task `pending` while the parser runs, the re-parse writes `done` back and
the queued fetch job then skips the task, so the refresh is lost. A re-parse should store its verdict only on a task
that has not changed since it was read.

## Context
- `modules/crawler/src/server/reparse.ts`: three `update(...).where(eq(tasks.id, row.id))` calls after
  `await runParser`.
- `enqueueCrawl` sets a refreshed task `pending` with a new `updatedAt`; the fetch handler skips a task that is not
  `pending`.

## Scope
- The update is conditional: the task is still `done` or `unavailable` and its `updatedAt` is the one read; a task
  that changed is left as it is and counted in a new `skipped` field of `ReparseReport`.
- Test: a parser that waits on a promise; during the wait `enqueueCrawl({ refresh: true })`; after it the task is
  still `pending` and the report counts it as skipped.
- CHANGELOG entry and a patch release (0.1.4).
- Out of scope: the crawl handler's own writes.

## Decisions (auto)
- The verdict is counted (`reparsed`, `failed`, `unavailable`) only when the update stored it; otherwise `skipped`.
- `skipped` is a new field of the report: additive, so a patch.

## Notes
- research skipped: the finding names the lines and the fix; `enqueueCrawl` and the handler were read before the plan.
- frame skipped: a concrete finding with a concrete fix.
