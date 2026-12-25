---
change_id: testing-bench-budgets
status: archived
---

# Plan: `@softure-ai/testing/bench`

Input: change.md, research.md. Complexity: medium (one package, a new entry of several modules). Starts after #2050
is merged (its `@softure-ai/testing/pg` exports).

## Phase 1: budgets, stats, local database (red tests first)

Files: `src/bench/budgets.ts`, `stats.ts`, `local-database.ts`, `index.ts` (new); `tests/bench-budgets.test.ts`.

- `Budget<S extends string>`, `Measurement<S>`, `Metric`, `Violation`, `findViolations(measurements, budgets)` (median
  of a `Summary`, overrides by name, unmeasured metric not judged).
- `summarize`, `timeMs`, `measureCpuReferenceMs({ iterations?, runs? })`.
- `checkLocalPostgres`, `assertLocalPostgres` (production refused; non-`postgres(ql)://` refused; host not local
  refused; the error never prints the URL).
- Evidence: exact-value tests incl. empty samples, even/odd medians, override, boundary (`value === limit` passes).

## Phase 2: the benchmarked server

Files: `src/process/child-server.ts` (moved helpers), `src/playwright/isolated-server.ts` (uses them),
`src/bench/server.ts`; `tests/bench-server.test.ts`, `tests/fixtures/bench-server/*`.

- `startBenchServer({ command, cwd?, env?, port, healthPath?, timeout?, cookie? })`: spawns with IPC and
  `--import STATEMENT_COUNTER_PRELOAD`, waits for health, returns `{ baseURL, request(path, { cookie?, method?, body? })
  → { ms, status, bytes, statements }, stop() }`. Requests are serialised; `statements` = read after − read before.
  Stops on `stop()`, on process `exit`, SIGINT and SIGTERM (handlers removed on stop).
- Evidence: a fixture server (plain `node:http` plus the real preload and a fake `pg` module that counts) answers a page
  that runs N queries: `statements === N`, `bytes` exact, status passed through; the server is gone after `stop()` and
  after the parent disconnects; isolated-server tests still pass.

## Phase 3: sections, guards, command, report

Files: `src/bench/sections.ts`, `options.ts`, `report.ts`, `run.ts`, `coverage.ts`; tests `bench-run.test.ts`,
`bench-coverage.test.ts`.

- `benchRoutes({ routes, touch, runs })`: per route, cold = first request after `touch()`, warm = the same again;
  statements and bytes from the cold request. `benchWrites({ writes, runs, countStatements })`: one in-process call
  timed and counted (via `installStatementCounter`), optionally followed by a page (`save` section, time to page).
  `benchCalls`: generic in-process or HTTP call. A sample under 1 ms fails the section ("measured nothing").
- `parseBenchArgs(argv)`: `--only <section|name>`, `--runs 1..4` (default 3), `--report-only`, `--json`, `--build`,
  `--port`; a bad flag is a usage error (exit 2).
- `runBench(config, argv)`: `assertLocalPostgres`, optional `build`, `snapshot()` row counts, start server, sections,
  `restore()` in `finally` and on signals, snapshot compared (differs → exit 2), report, exit 0 / 1 / 2. `--json` prints
  `{ cpuReferenceMs, measurements, violations }`.
- `formatReport`: one table (section, name, cold, warm, ms as median with range, statements, bytes, budget mark) plus
  the CPU reference line.
- `findMissingScenarios({ entries, scenarios, exemptions })`: every entry (write handler, tool, route) has a scenario
  or a named reason; returns the missing and the stale exemptions, for the app's unit test.
- Evidence: `runBench` with fake sections and fake server: exit codes for hold, exceeded, failed section, snapshot
  drift; `--report-only` exits 0 with violations; `--only` filters; coverage guard exact lists.

## Phase 4: docs, changelog, gates

README "Benchmarks" section (setup, the app's script, budgets, what the app learned), exports table, CHANGELOG
`## Unreleased`. Gates: typecheck, lint (incl. language), `vitest run foundation/testing tests/repo`, build.

## Progress

- [x] Phase 1: budgets, stats, local database (`vitest run foundation/testing/tests/bench-budgets.test.ts`: 22 of 22 pass)
- [x] Phase 2: the benchmarked server (shared child-server helpers; real preload + PGlite wire database: `vitest run foundation/testing/tests/bench-server.test.ts pg-statement-counter.test.ts`: 11 of 11 pass)
- [x] Phase 3: sections, guards, command, report (against a fake server; `vitest run foundation/testing/tests/bench-run.test.ts`: 22 of 22 pass)
- [x] Phase 4: docs, changelog, gates (README "Benchmarks", CHANGELOG `## Unreleased`; `npm run typecheck` 0, `npm run lint` 0,
  `vitest run foundation/testing tests/repo`: 1606 passed, 173 skipped; `npm run build` 0)
- [x] Implementation review (reviews/impl-review.md, approved)
