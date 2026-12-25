---
change_id: testing-bench-budgets
status: researched
---

# Research: a benchmark runner with budgets

## What exists

- `@softure-ai/testing` (0.9.0) has no benchmark code. Entries: `.`, `./vitest-setup`, `./vitest-dom-setup`, `./dom`,
  `./playwright`, `./guards`, `./guards/next`. `pg` is an optional peer loaded lazily
  (`src/playwright/database-client.ts`).
- `src/playwright/isolated-server.ts` already spawns an app server as the leader of a process group, checks the port is
  free, keeps an output tail, waits for a health path and stops the group (SIGTERM, then SIGKILL after 5 s). It imports
  only `node:` modules, so its helpers can serve a bench server too.
- `src/guards/` has source-file walkers (`source-files.ts`) usable by a coverage guard that lists the app's handlers.

## The statement counter (#2050, in flight)

Agreed with the #2050 thread (2026-12-25), all in `@softure-ai/testing`:

- `@softure-ai/testing/pg`: `installStatementCounter({ pg?, from? })` returns `() => number`, a cumulative count of
  `pg.Client.prototype.query` calls in the process (begin/commit included); installing twice reuses one counter.
- `readProcessStatements(child, { timeoutMs? })`: the child's cumulative count over IPC.
- Preload `@softure-ai/testing/pg/preload` (`STATEMENT_COUNTER_PRELOAD`) for `node --import`: counts, answers IPC
  (`{ type: "softure:statements", id }` → `{ type, id, statements }`), exits on parent `disconnect`.
- No reset: a request's count is the difference of a read before and a read after.

So a benchmarked server is spawned with `stdio` including `"ipc"` and `NODE_OPTIONS=--import <preload>`, and one request
at a time keeps the difference exact.

## The reference (an adopting app's `scripts/perf/`)

- `budgets.ts`: `Budget { id, title, section, metric, limit, overrides? }`, `Measurement { section, name, coldMs?,
  warmMs?, ms?, statements?, bytes? }`, `findViolations` judged by the median; a measurement without the budget's metric
  is not judged. Generic as is, except the app's `Section` union and its `BUDGETS`.
- `stats.ts`: `summarize` (median, min, max, samples; throws on none), `timeMs`, `measureCpuReferenceMs` (fixed loop,
  median of five). Generic as is.
- `local-database.ts`: `checkLocalPostgres(url, nodeEnv)` / `assertLocalPostgres`. Generic as is.
- `server.ts`, `options.ts`, `report.ts`, `run.ts`, `routes.ts`, `writes.ts` are described in the issue, not quoted:
  the shapes below follow the issue's text.

## Lessons from the issue that the code must carry

- A sample under 1 ms fails its section (a cache that made a reused input free reported 0 ms).
- A killed run leaves the account changed: the app's `restore()` runs at the end and on SIGINT/SIGTERM, and a row-count
  snapshot before and after must match, else exit 2.
- The server is the production build, started with the app's runtime options; `--build` runs the app's build first.
- The preload exits on disconnect, so a killed benchmark leaves no server on the port.
- Durations vary ~20% between runs: the report prints the CPU reference; the unit suite asserts counts only.

## Risks

- The counter is not on master yet: implementation waits for #2050's merge (constraint in change.md).
- Bench tests must not depend on timing: they use a fake clock (`now` injected) and a tiny node HTTP server fixture
  with a fake `pg`-free statement source, so they are deterministic.
