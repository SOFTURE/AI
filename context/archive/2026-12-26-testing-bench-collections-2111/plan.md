---
change_id: testing-bench-collections-2111
status: archived
---

# Plan: the server's collections next to the memory verdict

Input: change.md, research.md. Complexity: small (one package entry, one new module and its preload).

## Phase 1: the watch and its report

Files: `src/bench/collections.ts`, `src/bench/collections-preload.ts`, `package.json` export
`./bench/collections-preload`, `index.ts`; test `tests/bench-collections.test.ts`.

- `CollectionsReport`: `short`, `full`, `incremental` (`{ count, ms }` each), `longestPauseMs`, `pauseThresholdMs`,
  `pausesOverThreshold`. `recordCollection(state, kind, duration)` adds a pause; `formatCollections(report)` prints
  `Server collections: N short (X ms in all), N full (X ms in all); the longest pause X ms, N over T ms.` with the
  incremental steps only when there are some; `readCollectionsFile(path)` parses the file (undefined when missing).
- The preload observes `gc` entries, writes the file (temp + rename) every second (timer unref'd) and on exit; path and
  threshold from `SOFTURE_BENCH_COLLECTIONS_FILE` / `SOFTURE_BENCH_COLLECTIONS_PAUSE_MS`.
- Evidence: exact aggregation and lines on recorded pauses; the bundled preload in a Node child that allocates writes a
  file whose counts are positive and consistent.

## Phase 2: server and run

Files: `src/bench/server.ts`, `run.ts`, `report.ts`; tests `bench-server.test.ts`, `bench-run.test.ts`.

- `startBenchServer({ collections: true | { pauseThresholdMs?, preload? } })`: a temp folder, the watch preload before
  the statement preload, the env; `readCollections()` (final once `stop()` returned; the folder removed after the last
  read on stop). With the watch, `stop()` waits up to 2 s for the server's own exit after the disconnect.
- `BenchServerHandle.readCollections?()`; `runBench` reads it after clean-up, `BenchResult.collections`, the line under
  the memory lines, the JSON report; on a failed run killed for memory it prints the line beside the limit.
- Evidence: the fixture server with the watch: report present, short count > 0 after an allocating request; without
  the watch the command line has no second `--import`; runBench report with a fake handle prints the exact line.

## Phase 3: docs, changelog, gates

README, CHANGELOG `## Unreleased`. Gates: typecheck, lint, `vitest run foundation/testing tests/repo`, build.

## Decisions (auto)

- Three buckets (short = minor, full = major, incremental = incremental marking and weak callbacks): the issue's line
  has short and full; the incremental steps are printed only when present.
- No budget metric for collections: the numbers come back from `readCollections()` and the JSON report, where an app
  holds its ceiling; a metric would need per-measurement values the collections do not have.
- The watch preload is a package export resolved from the server's `cwd`, like the statement preload.

## Progress

- [x] Phase 1: the watch and its report (c12864c; `vitest run foundation/testing/tests/bench-collections.test.ts`: exact
  totals and lines on recorded pauses, the issue's line, an unknown kind counted as incremental, a refused threshold
  and file; an in-process watch writes at once and on stop, file equal to `read()`, no `.next` file left)
- [x] Phase 2: server and run (87914d9; `bench-server.test.ts`: the fixture server with the bundled watch preload has two
  `--import`, short collections after `/allocate`, final totals after stop and the same after the folder is gone; no
  watch unless asked; a NaN threshold refused before start; runBench prints the line third and beside a kill for memory)
- [x] Phase 3: docs, changelog, gates (e98373d; `vitest run foundation/testing tests/repo`: 68 files passed, 4 skipped
  (browser) after `apt-get install openssh-client` for the deploy-workflows test; typecheck, eslint, language gate
  and `npm run build -w @softure-ai/testing` clean, `dist/bench/collections-preload.js` built)
