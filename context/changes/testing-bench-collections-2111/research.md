---
change_id: testing-bench-collections-2111
status: in_progress
---

# Research: the server's garbage collections in the benchmark

## What exists (testing 0.13.0)

- `startBenchServer({ memoryLimitMb })` runs the server in a control group and `readMemoryLimit()` answers the peak and
  the out-of-memory kills; `runBench` prints `formatMemoryLimit` under the CPU reference and in the JSON report.
- The server gets `--import <statement counter preload>` (a package specifier resolved from the server's `cwd`, an
  export of its own: `@softure-ai/testing/pg/preload`). The preload exits the server when the parent disconnects;
  `stop()` disconnects, then sends SIGTERM to the group (SIGKILL after a grace).

## Findings

- `PerformanceObserver` with `entryTypes: ["gc"]` gets one entry per pause: `duration` in ms and `detail.kind`, one of
  `constants.NODE_PERFORMANCE_GC_MINOR` (1, scavenge: a short collection), `MAJOR` (4, mark-compact: a full one),
  `INCREMENTAL` (8, incremental marking step) and `WEAKCB` (16, weak callbacks). Checked on Node 22.24: a loop that
  allocates gave `{ 1: 15, 4: 2, 8: 1 }`.
- Incremental marking steps belong to a full collection but are pauses of their own; counting them as full
  collections would inflate the count, leaving them out would hide pause time. They get a bucket of their own.
- An out-of-memory kill (SIGKILL) runs no exit handler: the numbers must be written while the server runs (every
  second, as the adopting app does) and once more on exit; written to a temporary file then renamed, so a reader never
  sees half a file.
- SIGTERM runs no `exit` handler either; the statement preload exits on disconnect (handlers run). With the watch on,
  `stop()` gives the server a moment to exit on its own after the disconnect before it signals.
- The parent reads the file after the server stopped: final numbers; while it runs: up to a second old.
