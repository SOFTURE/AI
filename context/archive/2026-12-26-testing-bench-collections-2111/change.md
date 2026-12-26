---
change_id: testing-bench-collections-2111
title: "testing: bench reports the server's garbage collections (count, time, longest pause) next to the memory verdict (issue #2111)"
status: archived
roadmap_item: null
issue: 2111
branch: claude/project-thread-dmwpfa
created: 2026-12-26
archived_at: 2026-12-26
updated: 2026-12-26
---

## Intent

A benchmark of a server under a memory limit (#2084) tells not only whether the server stayed inside its limit but how:
how many short and full collections it ran, how long they took in all, its longest pause and how many pauses were over
a threshold. The run prints the line beside the memory verdict and returns the numbers, so an app can hold a ceiling on
them (#2111, labels `enhancement`, `pkg: testing`).

## Scope

- `foundation/testing/src/bench/` (a collections module and its preload, server, run, report, index).
- `foundation/testing/package.json` (the preload's export), `tests/bench-*.test.ts`.
- `foundation/testing/README.md`, `CHANGELOG.md`, the version bump at release.

## Constraints

- Opt in: a server started without the watch runs exactly as in 0.13.0 (same arguments, same report).
- No dependency: the preload uses `node:perf_hooks` `gc` entries only.
- Durations are never asserted by value in tests; counts, shapes and lines are.

## Notes

- Frame: skipped. The issue names the gap, the proposed API and a working version in an adopting app.

## Done

- The server's garbage collections (short, full and incremental counts and time, the longest pause, the pauses over a
  threshold) beside the memory verdict: `startBenchServer({ collections })`, `readCollections()`, the watch preload
  `@softure-ai/testing/bench/collections-preload`, the report line and the JSON report of `runBench` (#2111). Released
  with the next `@softure-ai/testing` version.
