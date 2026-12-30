---
change_id: testing-collections-write-race
title: "startCollectionWatch: the final write never races the interval write (issue #2158)"
status: archived
roadmap_item: null
issue: 2158
branch: claude/testing-collections-race-1798648736
created: 2026-12-30
updated: 2026-12-30
archived_at: 2026-12-30
---

## Intent
`startCollectionWatch` (`@softure-ai/testing/bench`) never throws from `stop()` and never leaves an older report
over the final one, however its interval write and its stop meet. Master's `ci` is green again on
`bench-collections.test.ts`.

## Context
Issue #2158: master's `ci` on 8aefcf3 failed with ENOENT renaming `collections.json.next` in `stop()`. The interval
writer renames the shared temp file on the thread pool while `stop()` writes and renames it synchronously.

## Constraints
- Same file format and the same exported API; `writeCollectionsFile` stays exported.
- Released as a testing patch.

## Notes
- frame skipped: a reproduced bug with one cause.

## Done
- `foundation/testing/src/bench/collections.ts`: every write of `startCollectionWatch` is synchronous on the main
  thread, so `stop()` never meets an in-flight write and its report is the last one written.
- `foundation/testing/tests/bench-collections.test.ts`: a test that stops 200 watches right after interval writes.
- testing 0.14.2 (patch), released after the merge.
