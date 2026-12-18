---
change_id: observability-query-rows-stage-spans
title: "observability: query spans carry the returned row count, and traceStage spans an app's stages (issue #1829)"
status: archived
roadmap_item: null
issue: 1829
branch: claude/project-thread-hjljie
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
An app that turns on `instrumentations: { pg: true }` sees on each query span how many rows the query returned
(`db.response.returned_rows`), and can wrap the stages of a request (the session check, each domain read, the view
building) in spans with one shared helper, `traceStage` / `traceStageSync`, instead of writing its own.

## Context
- Issue #1829 (labels `enhancement`, `pkg: observability`), found while an adopting Next.js app ran 0.8.14 with
  `pg: true`.
- `PG_CONFIG` in `foundation/observability/src/node/pg-queries.ts` sets only `requestHook`; the instrumentation
  instance is kept on `globalThis`, so an app cannot add a `responseHook` itself.
- The adopting app's stage helper (about 90 lines and 140 of tests) records the outcome (ok, refused for a
  `{ ok: false }` result, error by class only), the count of a returned list, and treats Next.js redirects and
  not-found as control flow.

## Scope
- In: `responseHook` in `pg-queries.ts`; `traceStage` and `traceStageSync` in the root entry; tests; README;
  CHANGELOG; release.
- Out: any change of the query span's name or text; metrics from stages.

## Notes
- frame skipped: the issue names the gap, the cause and the wanted shape.

## Done
- Query spans record `db.response.returned_rows` (`rows.length`, summed over a multi-statement query, `rowCount`
  only without rows); never the rows.
- `traceStage` / `traceStageSync` (root entry): active stage span, `stage.outcome`, `stage.items`, error by class
  only, Next.js redirect and not-found as control flow, no-op without a provider.
- Released as `@softure-ai/observability` 0.8.15.
