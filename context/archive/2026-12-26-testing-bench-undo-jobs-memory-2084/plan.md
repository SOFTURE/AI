---
change_id: testing-bench-undo-jobs-memory-2084
status: archived
---

# Plan: undo journal, proven writes, jobs, rows, memory limit

Input: change.md, research.md. Complexity: medium-high (one package entry, six additions).

## Phase 1: undo journal and rows metric

Files: `src/bench/journal.ts` (new), `budgets.ts`, `report.ts`, `run.ts`, `index.ts`; test `bench-journal.test.ts` (PGlite).

- `openUndoJournal(client, { schema?, exclude?, folders? })` -> `UndoJournal { countWrittenRows(), settle(), undo(),
  finish() }`. Opening undoes a journal a killed run left, then takes per-table content hashes and sequence values,
  installs the journal schema `softure_bench_undo`, its trigger function and one trigger per table.
- `undo()` replays the journal newest first under `session_replication_role = replica` (insert -> delete by primary
  key or whole row, delete -> insert, update -> set old values), puts sequences back, empties the journal and copies
  folders back. `settle({ quietMs?, timeoutMs? })` waits until the journal stops growing. `finish()` undoes, drops
  the triggers and schema, compares hashes and returns the tables that differ.
- `Measurement.rows`, `Metric` `"rows"`, a `rows` report column. `BenchConfig.journal` handed to sections; `runBench`
  finishes it at clean-up and exits 2 naming the tables that differ.
- Evidence: inserts, updates, deletes, cascades, identity and generated columns, a table without a key, sequences all
  back with equal hashes; a journal left behind undone on open; a differing table named.

## Phase 2: proven writes and the job section

Files: `src/bench/sections.ts`, `src/bench/jobs.ts` (new); tests `bench-run.test.ts`, `bench-jobs.test.ts`.

- `WriteScenario`: `prepare` also a SQL string (run on the journal's client), `setup()`, `check(answer)` (a `Response`
  read as text, anything else as it is), `writes?: false`. With a journal: one checked call outside the measurement,
  failed when no row was written; per sample prepare/setup, the write, rows written, undo. Failures of every scenario
  are collected and thrown together.
- `benchJobs({ section?, jobs: [{ name, queue, prepare?, setup?, writes? }], run })`: `queue()` may stay open until
  the job is done; `run({ logger })` (the app's `runDueJobs`) is called until a job ran; time, statements and rows of
  that call; a failed, retried or missing job fails with the logged error.
- Evidence: exact counts and failure messages with fake clocks and a PGlite journal.

## Phase 3: memory limit and the phone menu

Files: `src/bench/memory-limit.ts` (new), `server.ts`, `run.ts`, `report.ts`, `browser.ts`; tests
`bench-memory-limit.test.ts`, `bench-browser.test.ts`.

- `startBenchServer({ memoryLimitMb })`: a cgroup v2 group (then v1) with the limit, the server joins it before it
  starts, `readMemoryLimit()` -> `{ limitMb, enforcedBy, peakMb?, oomKills? }`, the group removed on stop; without a
  group `--max-old-space-size` and `enforcedBy: "none"`. The report prints a line and a kill exits 1.
- `benchBrowser` `menu` (section) and per-scenario `menu`: the selector of the button opening the menu sheet, tapped
  before the link.
- Evidence: a temporary cgroup root gets the limit and the pid; the fallback adds the Node option; the report line
  exact; the browser fixture's hidden link reached through its menu button.

## Phase 4: docs, changelog, gates

README, CHANGELOG `## Unreleased`. Gates: typecheck, lint, `vitest run foundation/testing tests/repo`, build.

## Progress

- [x] Phase 1: undo journal and rows metric (7a2733a; `vitest run foundation/testing/tests/bench-journal.test.ts`: 6 of 6
  pass on PGlite, and on a real PostgreSQL 16.16 through a 4-connection `pg` pool in a scratch run)
- [x] Phase 2: proven writes and the job section (7a2733a; `vitest run foundation/testing/tests/bench-proven-writes.test.ts`:
  7 of 7 pass, also on PostgreSQL 16.16)
- [x] Phase 3: memory limit and the phone menu (f2c57da; `bench-memory-limit.test.ts` 5 of 5, `bench-server.test.ts` 9 of 9,
  `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium bench-browser.test.ts` 7 of 7; a scratch run in this container's
  cgroup v1 killed a 64 MB group's allocating Node and read `{ peakMb: 64, oomKills: 1 }`)
- [x] Phase 4: docs, changelog, gates (f2c57da; `npm run typecheck` 0, `eslint foundation/testing` 0, `lint:language` 0,
  `vitest run foundation/testing tests/repo`: 1327 passed, 179 skipped (deploy-workflows after installing
  openssh-client: 319 of 319), `npm run build` 0)
- [x] Implementation review (reviews/impl-review.md, approved)

## Decisions (auto)

- The job section takes the app's `runDueJobs` as a function (`run({ logger })`) and the queue call as a function: no
  dependency on `@softure-ai/jobs`, and a payload is enqueued by the app's own `enqueueJob` call.
- The journal is a `BenchConfig` field, so both write and job sections share one and `runBench` finishes it.
- `settle` means "the journal stopped growing": a server that writes after its answer (`after()`) is settled before
  rows are counted and undone.
- An out-of-memory kill counts as exceeded (exit 1), like a budget.
