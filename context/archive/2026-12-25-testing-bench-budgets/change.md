---
change_id: testing-bench-budgets
title: "testing: a benchmark runner with budgets as data and a coverage guard (issue #2051)"
status: archived
archived_at: 2026-12-25
roadmap_item: null
issue: 2051
branch: claude/project-thread-gyoumb
created: 2026-12-25
updated: 2026-12-25
---

## Intent

An app on the packages states its performance budgets as data and checks them with one command. A new
`@softure-ai/testing/bench` entry owns the generic part of a benchmark an adopting app built for its signed-in pages:
budgets and their check, timing statistics with a CPU reference, a benchmarked production server that reports time,
status, bytes and SQL statements per request, cold and warm samples, route, write and call sections, the refusal of any
database that is not a local Postgres, the command (`--only`, `--runs`, `--report-only`, `--json`, `--build`, `--port`;
exit 0 / 1 / 2) and a coverage guard for the unit suite. The seed, the routes, the scenarios and the budget values stay
in the app (#2051, labels `enhancement`, `pkg: testing`).

## Scope

- `foundation/testing/src/bench/` (new) and the `./bench` export in `package.json`.
- `foundation/testing/tests/bench-*.test.ts` (new) and fixtures.
- `foundation/testing/README.md` (a Benchmarks section with what the app learned), `CHANGELOG.md`, the version bump.

## Constraints

- Statements are counted with the counter of #2050 (its `pg` process counter and the `node --import` preload for a
  spawned server). This change is implemented after #2050 is merged and uses its exports; it does not write a second
  counter.
- `pg` stays an optional peer; the bench entry loads nothing from Playwright.
- Durations are never asserted in the unit suite; only counts (statements, bytes) and the coverage guard are.

## Notes

- Frame: skipped. The issue states the problem, the measured outcome in an adopting app and the reference code.

## Decisions (auto)

- One entry `./bench`, no `bin`: the app keeps a small script (`scripts/perf/run.ts`) that passes its sections and
  budgets to `runBench(config, argv)`, which returns the exit code. A package binary could not know the app's
  scenarios.
- `Section` is the app's string, not a fixed union: budgets and measurements are generic over it.
- Process helpers of `isolated-server.ts` (port check, output tail, health wait, process-group stop) move to a shared
  module used by both servers, instead of a copy.
- Version: minor (0.10.0); no workspace package depends on `@softure-ai/testing` by a caret range that a minor breaks.

## Done

- `@softure-ai/testing/bench` (next testing release, 0.10.0 with #2050's `./pg`): budgets as data and
  `findViolations`, `summarize` / `timeMs` / `measureCpuReferenceMs`, `startBenchServer` with the statement counter
  preloaded, `benchRoutes` / `benchWrites` / `benchCalls`, `runBench` (`--only`, `--runs`, `--report-only`, `--json`,
  `--build`, `--port`; exit 0 / 1 / 2), `assertLocalPostgres`, `assertBenchCoverage`. Closes #2051.
