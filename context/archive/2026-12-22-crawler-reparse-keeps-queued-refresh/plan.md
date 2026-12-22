# Plan: crawler-reparse-keeps-queued-refresh

## Approach
One phase, test first: a refresh queued while the parser runs survives the re-parse.

## Phases
### Phase 1: conditional re-parse update
- Test first (`modules/crawler/tests/crawl.test.ts`, `reparseSource`): a parser that waits on a promise; while it
  waits, `enqueueCrawl({ refresh: true })`; then the task is `pending` and the report is
  `{ reparsed: 0, failed: 0, unavailable: 0, expired: 0, skipped: 1 }`. Existing report assertions gain `skipped: 0`.
- `reparse.ts`: one `storeVerdict` update with `status in (done, unavailable)` and `updatedAt = row.updatedAt`,
  `.returning({ id })`; an empty result counts as skipped. CHANGELOG 0.1.4, version 0.1.4.
- Done when: the crawler tests, typecheck and lint pass.

## Progress
- [x] Phase 1: conditional re-parse update (a8cc937; test first, red with `reparsed: 1` instead of `skipped: 1`; crawler 40 tests, typecheck, eslint and the language gate green; version 0.1.4 in package.json, module.json and the lockfile)
