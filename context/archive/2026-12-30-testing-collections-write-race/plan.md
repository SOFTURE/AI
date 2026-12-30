# Plan: testing-collections-write-race

## Approach
One phase, TDD: a test that stops many watches right after interval writes fails today with ENOENT; then the
interval writes synchronously like the start and the stop.

## Decisions (auto)
- D1 Synchronous interval write (research option 2): the only way the stop's write is guaranteed last without waiting
  in an `exit` handler; one tiny write a second does not move the benchmark's numbers.
- D2 Keep `writeCollectionsFile` exported (public API) though the watch no longer uses it.
- D3 Release testing 0.14.2 (patch) right after the merge.

## Phase 1: one writer thread (TDD)
- Files: `foundation/testing/src/bench/collections.ts`, `foundation/testing/tests/bench-collections.test.ts`,
  `foundation/testing/CHANGELOG.md`.
- Test: 200 watches, each on its own file with `intervalMs: 1`, stopped after 2 to 5 ms: no stop throws, each file
  holds the watch's final report, and no temp file is left.
- Done when: the test fails before the fix and passes after it, five runs in a row; typecheck, lint and the testing
  package's tests pass.

## Progress
- [x] Phase 1 (fce9821): the interval writes with `writeCollectionsFileSync` (errors retried on the next tick);
  the new test (200 watches, `intervalMs: 1`, stopped after 2 to 5 ms) failed twice in a row before the fix with
  `ENOENT ... collections-72.json.next` and passed five runs in a row after it; `npm run typecheck` and ESLint on the
  two files exit 0; `vitest run foundation/testing` 24 files passed. Version bump to 0.14.2 in 6fa4279.
