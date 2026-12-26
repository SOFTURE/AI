---
change_id: testing-bench-collections-2111
verdict: approved
---

# Implementation review

- Plan followed: `collections.ts` (totals, line, file, watch), `collections-preload.ts` as the package export
  `./bench/collections-preload`, `startBenchServer({ collections })` with `readCollections()`, `runBench` and the
  report; everything exported from `@softure-ai/testing/bench`.
- Compatibility: without `collections` the server's command line, environment, stop and report are those of 0.13.0
  (the existing bench tests pass unchanged); new fields optional.
- Correctness: the file is written at start, every second (unref'd timer, writes chained) and on exit, each through a
  `.next` file renamed into place; `stop()` lets a watched server exit on the disconnect (at most 2 s) before it
  signals, so the last write runs; the threshold is checked before a control group or folder is made; the folder is
  removed after the final read, which is kept.
- Tests: exact values on recorded pauses; real pauses only for consistency (count > 0, over-threshold <= pauses).
- Gates: typecheck, lint, language, `vitest run foundation/testing tests/repo`, build green.

Verdict: approved.
