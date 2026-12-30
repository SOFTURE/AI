# Plan review: testing-collections-write-race

Verdict: approved.

- Scope matches change.md: one module, its test and the changelog; no API or format change.
- The test reproduces the failure deterministically enough (it failed on every local run) and asserts outcomes
  (no throw, final report, no temp file), not durations.
- D1's synchronous write runs inside the benchmarked server; at ~200 bytes a second the cost is far below the
  benchmark's resolution.
