# Plan: crawler-reparse-clears-last-error

## Approach
One phase, test first: a re-parse that fails on a task that was `unavailable` ends with `lastError: null`.

## Phases
### Phase 1: clear lastError on a failed re-parse
- Test first (`modules/crawler/tests/crawl.test.ts`, `reparseSource`): crawl a page the parser calls private, then
  re-parse it with a parser that throws; expect `{ reparsed: 0, failed: 1, unavailable: 0, expired: 0 }` and the task
  `{ status: "done", result: null, parseError: "crawler.parse_threw", lastError: null }`.
- `reparse.ts`: `lastError: null` in the failed branch's update; CHANGELOG 0.1.2.
- Done when: the crawler tests, typecheck and lint pass.

## Progress
- [x] Phase 1: clear lastError on a failed re-parse (cf9b383; test first, red with `lastError: "app.private"`; crawler 38 tests, typecheck, eslint and the language gate green; version 0.1.2 in package.json, module.json and the lockfile)
