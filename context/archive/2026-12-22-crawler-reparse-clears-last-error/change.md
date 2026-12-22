---
change_id: crawler-reparse-clears-last-error
title: "crawler: a failed re-parse clears the task's last error"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-t0086d
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review (#1876) found that `reparseSource` leaves a stale `lastError` on a task whose re-parse fails. A task that
was `unavailable` (for example `app.private`) and whose parser now throws becomes `done` with a `parseError`, but
keeps the old `lastError`. A fresh crawl that ends in a parse error stores `lastError: null`; a re-parse should store
the same state.

## Context
- `modules/crawler/src/server/reparse.ts`: the failed branch sets `status: "done"`, `result: null`, `parseError`,
  but not `lastError`. The result and unavailable branches both set `lastError`.
- `handler.ts` ends a parse error of a fresh crawl with `lastError: null`.

## Scope
- The failed branch of `reparseSource` sets `lastError: null`.
- Test: a task left `unavailable` with `lastError: "app.private"`, re-parsed by a throwing parser, reports
  `{ failed: 1 }` and ends `{ status: "done", parseError: "crawler.parse_threw", lastError: null }`.
- CHANGELOG entry and a patch release.
- Out of scope: other branches of `reparseSource` and the crawl handler.

## Decisions (auto)
- Patch release (0.1.2): no API change; only the stored state after a failed re-parse.

## Notes
- research skipped: the finding names the line and the fix; the handler's behaviour was read before the plan.
- frame skipped: a concrete finding with a concrete fix.
