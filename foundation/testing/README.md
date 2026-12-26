# @softure-ai/testing

Test tools shared by SOFTURE apps and modules:

- a Vitest setup file that pins the tests to a time zone with a negative offset, so code that forgets
  an explicit zone fails ([Test time zone](#test-time-zone)), and shifts the test clock to `TEST_TODAY`
  while time keeps running, so date logic can be tested for a day that has not come yet
  ([Clock shift](#clock-shift));
- a Vitest preset with the settings every Next.js app on SOFTURE packages needs
  ([Vitest preset](#vitest-preset)), with an opt-in happy-dom project for component interaction tests
  ([DOM tests](#dom-tests));
- Playwright helpers for black-box tests of an app: a `test` with its own client address per test, a
  config preset, client addresses, the auth forms, unique test data, the product select, polling, links
  and assertions ([Playwright helpers](#playwright-helpers));
- SQL statement counts of a node-postgres process, in the process and in a spawned server
  ([Statement counts](#statement-counts));
- a benchmark runner with budgets as data: cold and warm page and request times, write and call times, what a desktop
  and a slowed phone browser draw, SQL statements, bytes and the server's peak memory, one command with exit codes, and
  a coverage guard for the unit suite ([Benchmarks](#benchmarks));
- a scripted fake `fetch` for code that takes an injected `fetch`, such as `requestJson` from
  `@softure-ai/core` or an API client ([Fake fetch](#fake-fetch));
- source guards for architecture tests: raw colours, inline copy, forbidden phrases, import lists, comment
  stripping and the Next.js server-action rules ([Source guards](#source-guards)).

## Installation

```bash
npm install --save-dev @softure-ai/testing
```

Inside this repository it is a workspace package.

## Test time zone

Code that converts explicitly to UTC or to the app's zone (`Europe/Warsaw`) gives the same result as
code that forgets the zone when the tests run in UTC or on a machine in that zone, so date tests can
pass by construction. In a zone with a negative offset the calendar day differs from UTC and from
European zones late in the evening, so a missing `timeZone` shows up as a wrong date.

The setup file (step 1 of [Clock shift](#clock-shift)) pins the process to `America/New_York`. Another
zone, for a one-off probe:

```bash
TEST_TZ=Europe/Warsaw npm test
```

**Pin it in the config as well.** Node applies `TZ` per process: the setup file can switch the zone in
Vitest's default `forks` pool, but not inside the worker threads of the `threads` and `vmThreads`
pools. There the setup fails with a message that names the fix instead of running in the wrong zone.
Calling `pinTestTimeZone()` at the top of the config pins the zone in the main process before any
worker starts, so it holds in every pool; it also picks the app's own zone when it is given one:

```ts
// vitest.config.mts
import { pinTestTimeZone } from "@softure-ai/testing";

pinTestTimeZone(); // or pinTestTimeZone("Asia/Tokyo"); TEST_TZ from the shell still wins

export default defineConfig({ test: { setupFiles: ["@softure-ai/testing/vitest-setup"] } });
```

The config stores the zone in `TEST_TZ`, where the setup file in each worker finds the same zone. A
name that is not a time zone fails the run: as `TZ` it would fall back to UTC silently.

## Clock shift

Date guards (a limit valid for one year, a price list that ends on a date) fail by design only on the
day their source stops being valid. Shifting the clock shows today what breaks then.

1. List the package's setup file in the Vitest config. `setupFiles` takes a bare package specifier
   as well as a path:

   ```ts
   // vitest.config.mts
   export default defineConfig({ test: { setupFiles: ["@softure-ai/testing/vitest-setup"] } });
   ```

   An app with setup code of its own can import the package from its file instead
   (`import "@softure-ai/testing/vitest-setup";` in `vitest.setup.ts`).

2. Run the tests on another day:

   ```bash
   TEST_TODAY=2027-01-02 npm test
   ```

   An optional script keeps the command short: `"test:at": "sh -c 'TEST_TODAY=$0 vitest run \"$@\"'"`, then
   `npm run test:at -- 2027-01-02`.

Without `TEST_TODAY` (or with it empty) the clock stays real and nothing is printed. With it, the setup
prints `[@softure-ai/testing] test clock shifted to <day> (TEST_TODAY)` on stderr, so a value left in the
shell or in a loaded `.env` cannot shift a normal run silently. A value that is not a real `YYYY-MM-DD`
date fails the run.

**A fixed default day.** An app that wants every run on a known day writes its own setup file with the
same functions:

```ts
// vitest.setup.ts
import { readTestToday, shiftClock } from "@softure-ai/testing";

shiftClock(readTestToday(process.env.TEST_TODAY) ?? "2027-01-02");
```

### How it behaves

- **A shift, not a freeze.** `Date` gets a fixed offset, so timeouts, durations and `setTimeout` work as
  usual. The day starts at noon local time, which keeps the same calendar day in every zone from UTC-11
  to UTC+11.
- **Only "now" moves.** `new Date()`, `Date.now()` and `Date()` are shifted; `new Date(value)`,
  `Date.UTC` and `Date.parse` are unchanged. `instanceof Date` still accepts dates made before the
  shift and by `structuredClone`.
- **With `vi.useFakeTimers()`.** Fake timers start from the shifted now; a test that sets its own time
  (`vi.useFakeTimers({ now })`, `vi.setSystemTime`) gets that time, and `vi.useRealTimers()` gives the
  shifted clock back.
- **Only the JavaScript clock moves.** Postgres (and PGlite) compute `now()` with the real date. A test
  that mixes both clocks, for example a token issued in SQL and checked in JavaScript, can fail under a
  large shift for reasons that say nothing about the date.
- **Module code takes the injected clock.** `@softure-ai/core`'s `Clock` (`systemClock`,
  `createTestClock`) stays the way modules read time ([core README](../core/README.md)); the shift also
  moves `systemClock`, because it reads the global `Date`.

## Vitest preset

A Next.js app on SOFTURE packages needs the same Vitest settings: the packages transformed by Vitest
(they ship ESM that imports `next/*` without extensions), `server-only` loadable outside Next,
`next/font/google` answered without a network, the pinned time zone and the clock setup file.
`softureVitestConfig()` returns them; the app merges its own config on top:

```ts
// vitest.config.mts
import { softureVitestConfig } from "@softure-ai/testing";
import { defineConfig, mergeConfig } from "vitest/config";

export default mergeConfig(
  softureVitestConfig(), // or softureVitestConfig({ timeZone: "Asia/Tokyo", inline: ["esm-only-package"] })
  defineConfig({ test: { include: ["tests/**/*.test.{ts,tsx}"] } }),
);
```

- `test.server.deps.inline`: `@softure-ai/*` plus `inline`.
- `server-only` and `client-only` load as empty modules.
- `next/font/google` exports the fonts the importing file names, and `next/font/local` a default loader;
  each font returns `{ className: "font-inter", variable: "font-inter-variable", style: { fontFamily: "'Inter'" } }`.
- `pinTestTimeZone(timeZone)` runs when the config loads ([Test time zone](#test-time-zone)).
- `test.setupFiles`: `@softure-ai/testing/vitest-setup` ([Clock shift](#clock-shift)); `setupFile: false`
  leaves it out for an app that imports it from its own setup file.

`vitest` is an optional peer dependency.

### DOM tests

A component that only works in a browser (a menu opened with Enter and moved with the arrow keys, a dialog that
gives focus back when it closes, anything rendered in a portal) is tested in a DOM, next to the app's other Vitest
tests. `dom: true` splits the run into two projects:

- `dom`: files named `*.dom.test.{ts,tsx}` (any `.js`/`.mjs`/`.cjs` variant too), in happy-dom, with
  `@softure-ai/testing/vitest-dom-setup`, which unmounts what a test rendered after each test;
- `node`: every other test, as before.

```bash
npm install -D happy-dom @testing-library/react @testing-library/dom @testing-library/user-event
```

```ts
// vitest.config.mts
export default mergeConfig(
  softureVitestConfig({ dom: true }),
  defineConfig({ test: { include: ["tests/**/*.test.{ts,tsx}"] } }),
);
```

```tsx
// tests/row-actions.dom.test.tsx
import { screen } from "@testing-library/react";
import { renderWithUser } from "@softure-ai/testing/dom";
import { expect, it } from "vitest";
import { RowActions } from "../src/row-actions";

it("opens with Enter and gives focus back on Escape", async () => {
  const { user } = renderWithUser(<RowActions />);
  await user.tab();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("menu")).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Actions" }));
});
```

`renderWithUser(ui, { render?, user? })` is Testing Library's `render` plus a `user` from `userEvent.setup()`; with
fake timers pass `{ user: { advanceTimers: vi.advanceTimersByTime } }`. Everything else (`screen`, `within`, `act`)
comes from `@testing-library/react`. `npx vitest --project dom` runs only the DOM tests. The four packages are
optional peers: an app without `dom` installs none of them.

## Statement counts

`@softure-ai/testing/pg`, for a benchmark or a script that runs on node-postgres (`pg` is an optional peer, resolved
when a counter is installed). The number of statements a request sends is the same on every machine, so it can be a
budget where a duration cannot. The count is taken on `pg.Client.prototype.query`, which every statement passes
through: a pool query checks a client out and calls it, and a transaction's statements, `begin` and `commit` included,
go to its client directly. A counter on the pool misses a transaction's statements (an adopting app read 13 on the
pool and 23 on the client for the same save). For the PGlite test database of a unit suite, use `recordStatements`
from `@softure-ai/db/testing`.

```ts
import { installStatementCounter } from "@softure-ai/testing/pg";

const read = installStatementCounter(); // pg resolved from process.cwd(), or { pg } / { from: dir }
const before = read();
await saveSomething();
const statements = read() - before;
```

A spawned server: preload the counter and give the child an IPC channel; read before and after one request.

```ts
import { fork } from "node:child_process";
import { readProcessStatements, STATEMENT_COUNTER_PRELOAD } from "@softure-ai/testing/pg";

const server = fork("server.js", [], { cwd: appDir, execArgv: ["--import", STATEMENT_COUNTER_PRELOAD] });
const before = await readProcessStatements(server);
await fetch(url);
const statements = (await readProcessStatements(server)) - before;
```

- The count is cumulative and never reset; installing twice on the same `pg` returns the same counter.
- The preload resolves `pg` from the server's working directory: a standalone Next.js build keeps `pg` external, and
  that is the instance the app uses.
- The preload exits the server when its parent disconnects, so a killed benchmark does not leave a server on the port
  answering the next run with an old build.
- IPC: the question is `{ type: "softure:statements", id }`, the answer `{ type: "softure:statements", id, statements
  }` (`STATEMENT_COUNT_MESSAGE`). `readProcessStatements` rejects when the child has no channel, exits or does not
  answer within `timeoutMs` (default 5000).
- Assert a floor next to the ceiling: a counter on the wrong `pg` instance counts 0 and passes every ceiling.

| Export (`@softure-ai/testing/pg`) | What it does |
| --- | --- |
| `installStatementCounter({ pg?, from? })` | Counts every statement of the process through `pg`; returns a reader of the total. |
| `readProcessStatements(child, { timeoutMs? })` | The cumulative count of a child started with the preload. |
| `startStatementCountService(read, host)` | What the preload runs on `process`: answers questions, exits on disconnect. |
| `STATEMENT_COUNTER_PRELOAD` | `"@softure-ai/testing/pg/preload"`, for `--import`. |
| `STATEMENT_COUNT_MESSAGE` | `"softure:statements"`, the IPC message type. |

## Benchmarks

`@softure-ai/testing/bench` runs an app's performance benchmark against its production build and judges it by budgets
written as data. The runner is generic; the seed, the routes, the write scenarios and the budget values stay in the
app. A benchmark is a script of the app (`scripts/perf/run.ts`), not a test: it needs a built app and a local Postgres.

```ts
// scripts/perf/run.ts
import pg from "pg";
import { benchCalls, benchRoutes, benchWrites, runBench, startBenchServer, type Budget } from "@softure-ai/testing/bench";
import { installStatementCounter } from "@softure-ai/testing/pg";

type Section = "route" | "save" | "write" | "mcp";

const BUDGETS: readonly Budget<Section>[] = [
  { id: "B1", title: "cold page", section: "route", metric: "coldMs", limit: 400 },
  { id: "B2", title: "warm page", section: "route", metric: "warmMs", limit: 60 },
  { id: "B4", title: "HTML size", section: "route", metric: "bytes", limit: 350_000, overrides: { "/setup": 450_000 } },
  { id: "B5", title: "SQL statements per page", section: "route", metric: "statements", limit: 12 },
  { id: "B6", title: "write handler statements", section: "write", metric: "statements", limit: 25 },
];

process.exitCode = await runBench(
  {
    budgets: BUDGETS,
    sections: [
      benchRoutes({ routes: ROUTES, cookie: SESSION_COOKIE, touch: touchAccount }),
      benchWrites({ writes: WRITES, cookie: SESSION_COOKIE }), // `page` on a write adds a "save" measurement
      benchCalls({ section: "mcp", calls: TOOL_CALLS, touch: touchAccount }),
    ],
    build: () => run("npm", ["run", "build"]),
    startServer: (port) =>
      startBenchServer({ script: ".next/standalone/server.js", port, env: { DATABASE_URL }, nodeOptions: ["--max-old-space-size=512"] }),
    readStatements: installStatementCounter({ pg }),
    snapshot: countAccountRows,
    restore: rebuildAccount,
  },
  process.argv.slice(2),
);
```

- **Command**: `--only <section|scenario>[,...]`, `--runs 1-4` (default 3), `--report-only`, `--json`, `--build`,
  `--port` (default 3100). Exit 0: the budgets hold (always with `--report-only`); 1: a budget is exceeded; 2: the run
  could not measure (a usage error, a refused database, a failed section, row counts that differ after `restore`, or
  tables the undo journal could not put back).
- **Budgets** `{ id, title, section, metric, limit, overrides? }` with `metric` one of `coldMs`, `warmMs`, `ms`,
  `firstByteColdMs`, `firstByteWarmMs`, `firstByteMs` (the time to the response's head, of the same requests),
  `statements`, `bytes`, `rows` (rows written, counted by the undo journal); a duration is judged by its median. `findViolations(measurements, budgets)` is the check.
- **Cold and warm**: `touch()` changes the account's data by one unit; cold is the first request after it, warm the
  same request again. Statements and bytes of a page are those of its cold request.
- **Sections**: `benchRoutes` (pages of the server), `benchWrites` (a handler called in this process: time and
  statements of one call, optionally followed by its page as "save to refreshed page"), `benchRequests` (any request
  over HTTP, such as a tool endpoint's `POST` or a server action, with statements and bytes), `benchBrowser` (what the
  person sees), `benchJobs` (worker jobs queued and run in this process) and `benchCalls` (any other call, timed in
  this process).
- **The server**: `startBenchServer` runs the build with Node, the [statement counter](#statement-counts) preloaded and
  an IPC channel, sends one request at a time and returns time, the time to the first byte (`fetch` resolved: the
  response's head), status, headers, bytes and the statements of that request (`readBody: true` adds the body). A page
  that streams a frame first is judged by its first byte: pages and requests record `firstByteColdMs` /
  `firstByteWarmMs` (or `firstByteMs`), printed as columns only when measured. A request that gets no answer fails
  the run naming the section, scenario, method and path, the cause's code (`ECONNREFUSED`, `UND_ERR_SOCKET`) and
  whether the server's process still runs (`readProcess()`: running, its exit code or its signal). It stops with the run, is killed when the run's process exits, and exits itself
  when the run disconnects. It returns the server's `pid` and `readPeakMemoryMb()` (the `VmHWM` of the server and its
  descendants, found by parent pid since Next.js renames its process); the report prints the peak.
- **Database**: `runBench` first calls `assertLocalPostgres()`: `DATABASE_URL` must be `postgres://` on `localhost`,
  `127.0.0.1` or `::1`, and `NODE_ENV` must not be `production`. Call it in the seed script too.
- **Report**: one table (medians with their range, statements, bytes, the exceeded budgets) and the CPU reference: the
  time of a fixed loop on this machine, printed so two runs on different machines can be told apart.

Requests and server actions, with a check of one answer before the measurement (`client.request` measures without
reading the body, so an error answer would pass unseen):

```ts
const actions = await readServerActionIds(".next"); // "<file>#<export>" -> the action id
const save = actions.get("app/settings/actions.ts#saveSettings") ?? "";

benchRequests({
  section: "mcp",
  cookie: SESSION_COOKIE,
  touch: touchAccount,
  requests: [
    {
      name: "list_tasks",
      path: "/api/mcp",
      init: { method: "POST", headers: { "content-type": "application/json" }, body: LIST_TASKS_JSON_RPC },
      check: (body) => (body.includes('"isError":true') ? "the tool answered an error" : undefined),
    },
    { name: "saveSettings", ...serverActionRequest({ id: save, page: "/settings", args: [SETTINGS] }) },
  ],
});
```

A request built per sample: `request(client)` instead of `path` and `init` is called untimed before the checked call
and every timed request, and may ask the server first. `withCurrentCopy` is such a builder: it reads the current
`ETag` untimed and sends the request with `If-None-Match`, expecting `304`; a scenario whose requests all expect a
status is exempt from the 1 ms sample guard, since the answer proves the server checked. `prepare` (SQL on the undo
journal, or a function) and `setup` run untimed before each sample of a write sent over HTTP; with a journal the
sample is undone after it and `rows` measured:

```ts
benchRequests({
  section: "api",
  cookie: SESSION_COOKIE,
  requests: [
    { name: "tasks unchanged", request: withCurrentCopy({ path: "/api/tasks" }) }, // 304 for the current copy
    {
      name: "choose offer",
      path: "/api/offers/choose",
      init: { method: "POST", headers: { "content-type": "application/json" }, body: CHOICE_JSON },
      prepare: "INSERT INTO offers (account_id, title) VALUES (1, 'bench offer')", // what the write consumes
    },
  ],
});
```

What the person sees: per run a new browser context with an empty cache, a full load of the screen to drawn
(`coldMs`, and the script and style it transferred as `bytes`), then a tap on the screen's link from `startPath` to
drawn (`warmMs`). Playwright is an optional peer, loaded only when a browser section runs.

```ts
benchBrowser({
  section: "phone",
  device: "phone", // 390 x 844, touch; "desktop" is 1280 x 800
  cpuSlowdown: 4, // CDP Emulation.setCPUThrottlingRate (the phone default)
  cookie: SESSION_COOKIE,
  startPath: "/",
  scenarios: [{ name: "tasks", path: "/tasks" }], // the link is a[href="/tasks"] unless `link` names one
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH, // a project that pins its own Playwright
});
```

- **Drawn** means the address matches and nothing is `aria-busy="true"` for two frames in a row. Mark a screen busy
  while it loads its data, or pass `isDrawn`, a page function called each frame with the expected path. Predicates
  are functions: a strict Content-Security-Policy refuses an evaluated string.

**A shared server, emulated.** Production may be a small share of a busy machine. Pin the server to the processors it
gets there, keep its neighbours busy and give it production's memory limit:

```ts
startBenchServer({
  script: ".next/standalone/server.js",
  port,
  cpus: "0", // taskset -c 0; ignored where taskset is missing (macOS)
  neighbours: { cpus: "0-1" }, // one busy process per listed processor, stopped with the server
  memoryLimitMb: 512, // the container's limit, enforced by a control group where one can be made
  collections: true, // or { pauseThresholdMs: 50 }: count the server's garbage collections
});
```

With `memoryLimitMb` the server joins a control group of its own with that limit (cgroup v2, then v1) before it
starts, and the report prints the group's peak, its out-of-memory kills and whether the server stayed inside; a kill
exits 1. Where no group can be made (no write access to the hierarchy, macOS), the server gets
`--max-old-space-size=<limit>` (unless `nodeOptions` sets one) and the report says the kernel enforced nothing.

With `collections` the server also loads `@softure-ai/testing/bench/collections-preload` (resolved from `cwd`, like the
statement counter), which observes its `gc` performance entries and writes their totals to a temporary file every
second and on exit, so a server killed for memory still leaves its last second. The report prints, under the memory
lines, how the server stayed inside:

```
Server collections: 3845 short (13965 ms in all), 52 full (1207 ms in all); the longest pause 69 ms, 2 over 50 ms.
```

Short collections are scavenges of the young generation, full ones mark-compact collections; incremental marking steps
and weak callbacks are printed apart when there are some. `readCollections()` on the server and `collections` in the
JSON report give the numbers, so a comparison (a larger `--max-semi-space-size` against the default, say) or a fixed
ceiling reads counts rather than durations inside the run-to-run noise.

On a phone the links often sit in a menu sheet: `menu` (on the section or a scenario) is the selector of the button
that opens it, tapped untimed before the link.

Read the production numbers beside the local ones: a local run tells a change apart from the code before it, on the
same machine, and production tells what people wait for. Compare counts (statements, bytes, peak memory) between the
two directly; compare durations only as ratios to a run of the same code on the same machine.

**Writes and jobs, undone.** An undo journal puts a local Postgres back after every write, so a write that inserts,
deletes or cascades is measured again from the same data, and proves that each write really wrote:

```ts
import pg from "pg";
import { runDueJobs } from "@softure-ai/jobs/server";
import { benchJobs, benchWrites, openUndoJournal, runBench } from "@softure-ai/testing/bench";

const pool = new pg.Pool({ connectionString: assertLocalPostgres() });
const journal = await openUndoJournal(pool, { schemas: ["public", "jobs"], folders: ["var/uploads"] });

process.exitCode = await runBench(
  {
    journal, // finished at the end: exit 2 names every table whose content differs from the start
    readStatements,
    budgets: [{ id: "J1", title: "A job rewrites few rows", section: "job", metric: "rows", limit: 50 }],
    sections: [
      benchWrites({
        writes: [
          {
            name: "deleteTask",
            prepare: "INSERT INTO tasks (id, account_id, title) VALUES (900, 1, 'to delete')", // SQL, undone with the write
            run: () => deleteTask({ id: 900 }),
            check: (answer) => ((answer as { ok: boolean }).ok ? undefined : "deleteTask refused its input"),
          },
          { name: "openAccount", writes: false, run: () => openAccount() }, // a read: no row needs to be written
        ],
      }),
      benchJobs({
        run: ({ logger }) => runDueJobs(jobsCtx, { handlers, logger }),
        jobs: [{ name: "rebuildSummary", queue: () => enqueueJob(jobsCtx, { queue: "summary", payload: { accountId: 1 } }) }],
      }),
    ],
  },
  process.argv.slice(2),
);
```

- **The journal**: `openUndoJournal(client, { schemas?, exclude?, folders? })` installs a row trigger on every table
  of `schemas` (default `public`) that copies the old and the new row as `jsonb` into the `softure_bench_undo` schema.
  `undo()` replays it newest first with `session_replication_role = replica` (no trigger fires, no foreign key is
  checked: the role must be a superuser or have the setting granted), puts sequences back and copies `folders` back.
  `settle()` waits until no row has been written for 50 ms (a server that writes after its answer);
  `countWrittenRows(except?)` counts row changes since the last undo; `finish()` undoes, removes the schema and its
  triggers and names the tables whose content hash differs from the start. A journal a killed run left behind is
  undone by the next `openUndoJournal` before anything writes. `TRUNCATE` is not journaled: `finish()` names the table.
- **Proven writes**: with a journal, `benchWrites` calls each write once outside the measurement, reads its answer in
  full (a `Response` as text) and passes it to `check`, and fails the scenario when no row was written (`writes: false`
  for a read). `prepare` (SQL or a function) and `setup` (other calls) run before each sample and are undone with it;
  `rows` is the rows one call wrote. Every scenario runs, and their failures are reported together.
- **Jobs**: `benchJobs({ jobs: [{ name, queue, prepare?, setup?, check?, writes? }], run, bookkeepingTables?,
  timeoutMs? })` calls `queue()` (which may stay open until the job is done), then `run` until it ran a job: `ms` and
  the statements of that run, `rows` outside the queue's own tables (`JOBS_BOOKKEEPING_TABLES`). A job that fails, is
  retried or cancelled, or never becomes due fails the scenario with the errors the run logged. `@softure-ai/jobs` is
  not a dependency: the app passes its own `runDueJobs` and `enqueueJob` calls.

The coverage guard goes in the unit suite, so a new handler without a scenario fails the tests:

```ts
import { assertBenchCoverage } from "@softure-ai/testing/bench";

it("benchmarks every write handler", () => {
  assertBenchCoverage({
    entries: Object.keys(writeHandlers), // what the code has
    scenarios: WRITES.map((write) => write.name), // what the benchmark measures
    exemptions: { exportCsv: "streams a file; measured by its e2e" }, // none on purpose, with the reason
  });
});
```

What an adopting app learned building it:

- Durations belong to the machine: two runs of the same code in one container differ by about 20%. Counts
  (statements, bytes, units of work) do not. The report shows both; only counts go into the unit suite.
- The benchmark measures the build, not the working tree: pass `--build` after a change.
- A seed must exercise the expensive path and fail when it does not: a data set that let the app's solver stop at its
  first step measured nothing.
- A benchmark needs guards of its own: a sample under 1 ms (`MIN_SAMPLE_MS`) fails its section, since a cache that
  made a reused input free once reported 0 ms for every sample.
- A killed run leaves the account changed: `restore` runs at the end, after a failure and on SIGINT or SIGTERM, and
  `snapshot` row counts before and after must match.
- Measure under the production limits too: pass production's Node options to the server (`nodeOptions`).

| Export (`@softure-ai/testing/bench`) | What it does |
| --- | --- |
| `runBench(config, argv)` | Runs the benchmark and returns the exit code (`BENCH_EXIT`: `ok` 0, `exceeded` 1, `failed` 2). |
| `startBenchServer({ script, port, args?, cwd?, env?, nodeOptions?, preload?, healthPath?, timeout?, cpus?, neighbours?, memoryLimitMb?, collections? })` | The benchmarked server: `{ baseURL, pid, pinnedCpus, neighbourPids, request(path, { cookie?, method?, body?, headers?, readBody? }) -> { ms, firstByteMs, status, headers, bytes, statements, body? }, readProcess(), readPeakMemoryMb(), readMemoryLimit(), readCollections(), stop() }`. |
| `withCurrentCopy({ path, init? })` | A scenario's `request`: reads the `ETag` untimed, then sends `If-None-Match` and expects `304`. |
| `sendRequest(client, section, name, path, init?)`, `describeCause(error)` | A request whose rejection becomes a named `BenchFailure`; the error with its cause's code and message. |
| `benchRoutes`, `benchWrites`, `benchRequests`, `benchBrowser`, `benchJobs`, `benchCalls` | The sections; a `BenchSection` of the app's own can be passed too. `BenchFailure` fails a run with exit 2. |
| `openUndoJournal(client, options?)`, `recoverLeftJournal(client)` | The undo journal (`countWrittenRows`, `settle`, `undo`, `finish`, `execute`); undoing a journal a killed run left. |
| `createMemoryGroup(limitMb)`, `joinGroupCommand(group, command, args)`, `formatMemoryLimit(report)` | The control group behind `memoryLimitMb`, the command that joins it, the report line. |
| `startCollectionWatch({ file, pauseThresholdMs?, intervalMs? })`, `readCollectionsFile(path)`, `formatCollections(report)`, `recordCollection(report, kind, ms)` | The watch behind `collections` (`CollectionsReport`: `short`, `full`, `incremental` as `{ count, ms }`, `longestPauseMs`, `pauseThresholdMs`, `pausesOverThreshold`), its file and the report line. |
| `readServerActionIds(buildDir)`, `serverActionRequest({ id, page, args?, cookie? })` | Server action ids from a Next.js build, and the `{ path, init }` that calls one. |
| `parseCpuList(list)`, `readPeakMemoryMb(pid)` | A `taskset -c` list's processors; the peak resident memory of a process tree in MB (`undefined` without `/proc`). |
| `findViolations(measurements, budgets)`, `readMetric` | The budget check. |
| `summarize(samples)`, `timeMs(run)`, `measureCpuReferenceMs()` | Median and range, a timed run, the CPU reference. |
| `checkLocalPostgres(url, nodeEnv)`, `assertLocalPostgres()` | The local-Postgres check, as a result or a throw. |
| `parseBenchArgs(argv)`, `formatReport(result)`, `formatJsonReport(result)` | The command's options and reports. |
| `findBenchCoverageGaps(input)`, `assertBenchCoverage(input)` | The coverage guard: missing scenarios, unknown scenarios, stale exemptions. |

## Fake fetch

Code that calls another service takes an injected `fetch`. `fakeFetch(routes)` answers it from a script and
never reaches the network:

```ts
import { fakeFetch } from "@softure-ai/testing";

const api = fakeFetch([
  { method: "GET", url: "https://api.example.com/v1/items?page=1", json: { items: [], next: null }, headers: { link: '<https://api.example.com/v1/items?page=2>; rel="next"' } },
  { method: "POST", url: /\/v1\/items$/, status: 429, headers: { "retry-after": "30" } },
  { url: "https://api.example.com/v1/down", throws: new TypeError("fetch failed") },
  { url: "https://api.example.com/v1/slow", delayMs: 60_000, repeat: true },
]);

await client({ fetch: api.fetch }).list();
expect(api.calls[0]).toMatchObject({ method: "GET", headers: { authorization: "Bearer t" } });
api.expectAllUsed(); // every scripted answer was used and no call went unanswered
```

- **Routing.** A route matches a method (any letter case; omitted, any method) and an exact URL (compared
  after URL normalisation, so `https://a.example` matches `https://a.example/`) or a `RegExp` tested against
  the full URL. A route answers one call, then is spent; `repeat: true` answers every matching call. For a
  call the first matching route that still answers wins, so routes with the same URL answer in the listed
  order.
- **Answers.** One of `json` (sent with `content-type: application/json` unless `headers` sets one),
  `body` (any `BodyInit`; use a string or bytes on a repeated route, since a stream is read once) or
  `throws` (the call rejects with that error, as a network failure does); with none, an empty body.
  `status` defaults to 200 and must be 200 to 599. Each call gets a fresh `Response`.
- **Delay.** `delayMs` waits before answering. When `init.signal` aborts during the wait (a timeout), the
  call rejects with the signal's reason; an already aborted signal rejects at once.
- **Records.** `api.calls` lists every answered call as `{ method, url, headers, body, json }`: the method
  in upper case, header names in lower case, the body as text (null without one) and parsed as JSON
  (undefined when it is not JSON). A URL-encoded or multipart body (a `URLSearchParams` or `FormData`, or a
  string sent with that content type) adds `form`, its fields in order: `{ kind: "text", name, value }` or
  `{ kind: "file", name, fileName, type, size }`. A `Request` input is read the same way; `init` wins over it.
- **Unmatched calls fail.** A call no route answers rejects with
  `fakeFetch: no scripted answer for <METHOD> <url>` and lands in `api.unmatched`. Code under test may
  catch that rejection (`requestJson` reports it as a network error), so `expectAllUsed()` throws for it
  too, together with every route that never answered.
- **Checked when built.** Two answers on one route, a body with status 204, 205 or 304, a status outside
  200 to 599 or a negative delay throws from `fakeFetch` itself, naming the route.

`api.fetch` fits `typeof fetch` and core's `FetchFunction`. The helper throws plain errors, so it needs no
Vitest at run time.

## API

| Export | What it does |
| --- | --- |
| `softureVitestConfig({ timeZone?, inline?, setupFile?, dom? })` | Pins the zone and returns the [Vitest preset](#vitest-preset) config; `dom: true` adds the `node` and `dom` projects ([DOM tests](#dom-tests)). |
| `DOM_TEST_PATTERN` | `"**/*.dom.test.?(c\|m)[jt]s?(x)"`: the files the `dom` project runs. |
| `@softure-ai/testing/vitest-dom-setup` | Setup entry of the `dom` project: unmounts what a test rendered after each test. |
| `renderWithUser(ui, { render?, user? })` (`@softure-ai/testing/dom`) | Renders `ui` and returns Testing Library's result with a `user` from `userEvent.setup()`. |
| `softureStubsPlugin()` | Just the Vite plugin with the `server-only` and `next/font` stubs. |
| `@softure-ai/testing/vitest-setup` | Setup entry: pins the zone (`TEST_TZ`, default `America/New_York`), then shifts the clock when `TEST_TODAY` is set. |
| `DEFAULT_TEST_TIME_ZONE` | `"America/New_York"`: the zone tests run in unless `TEST_TZ` names another. |
| `readTestTimeZone(value)` | Returns the zone a `TEST_TZ` value names, or the default for an unset or empty value; throws a `RangeError` for a name that is not a time zone. |
| `pinTimeZone(timeZone)` | Switches the process to the zone through `TZ`; throws when the zone is unknown or the switch did not take effect (a worker thread). |
| `pinTestTimeZone(timeZone?)` | For the Vitest config: pins `TEST_TZ` from the shell, else `timeZone` (default `America/New_York`), stores it in `TEST_TZ` and returns it. |
| `readTestToday(value)` | Returns the day, or null for an unset or empty value; throws a `RangeError` for anything else that is not a real `YYYY-MM-DD` date. |
| `shiftClock(day)` | Moves the global `Date` to noon of `day` and lets it run; shifting again replaces the earlier shift. |
| `restoreClock()` | Puts the real `Date` back; does nothing when the clock is not shifted. |
| `isClockShifted()` | Whether the global `Date` is shifted. |
| `fakeFetch(routes)` | A scripted [fake fetch](#fake-fetch): `{ fetch, calls, unmatched, expectAllUsed }`; throws for a route that cannot be answered as scripted. |
| `FakeFetchRoute`, `FakeFetchCall`, `FakeFetch` | The types of a route, a recorded call and the fake. |

## Playwright helpers

`@softure-ai/testing/playwright`, for the e2e of an app. `@playwright/test` is an optional peer
dependency: an app that only uses the clock shift does not install it.

```ts
import { authMessages } from "@softure-ai/auth";
import { expect, registerAccount, test, uniqueEmail } from "@softure-ai/testing/playwright";

test("a new account lands on its page", async ({ page }) => {
  await registerAccount(page, { copy: authMessages.en, email: uniqueEmail("e2e"), password: "correct horse battery" });
  await expect(page.getByRole("heading")).toBeVisible();
});
```

**A client address per test.** `test` and `expect` from `@softure-ai/testing/playwright` are
Playwright's, with one more fixture: `clientAddress`, a fresh random address per test that `page`,
`context` and `request` send on top of the configured `extraHTTPHeaders`. `@softure-ai/security` keys
rate limits on it, so a test never finds a bucket another test filled. An app that has fixtures of its
own extends this `test` instead of Playwright's, and makes the import a rule with
`@softure-ai/config`'s ESLint preset:

```ts
// eslint.config.mjs
createSoftureEslintConfig({ tsconfigRootDir: import.meta.dirname, fixtures: { module: "@softure-ai/testing/playwright" } });
```

A test that sets `extraHTTPHeaders` itself (`test.use`) keeps its address. A page from
`browser.newContext()` does not get one: `openPageAsNewClient(browser)` opens a second visitor.

**Config preset.** `softurePlaywrightUse({ blockHosts?, chromiumPath? })` returns the `launchOptions` to
spread into `use`: the Chromium in `PLAYWRIGHT_CHROMIUM_PATH` (cloud sessions and CI ship their own)
and hosts the browser must never reach, such as the production domain. A link or a redirect built on
the wrong origin then fails with `ERR_NAME_NOT_RESOLVED` instead of writing to production:

```ts
// playwright.config.ts
use: { ...softurePlaywrightUse({ blockHosts: ["example.com", "*.example.com"] }), baseURL: "http://localhost:3100" },
```

| Export | What it does |
| --- | --- |
| `test`, `expect` | Playwright's, with the `clientAddress` fixture sent by `page`, `context` and `request`. |
| `test.use({ settleServerActions })`, `trackServerActions(context, { timeout? })`, `isServerActionRequest(request)` | Navigations wait for pending server actions (on by default, 30 s, `SERVER_ACTION_SETTLE_TIMEOUT_MS`); the tracker for a context of your own; the check for a `Next-Action` POST. |
| `test.use({ settleHydration })`, `trackHydration(context, { timeout? })`, `waitForInteractive(page, { timeout? })` | Navigations return once a Next.js page is interactive (on by default, 30 s, `HYDRATION_TIMEOUT_MS`), also in contexts the test opens with `browser.newContext()` or `browser.newPage()`; the tracker for a context of your own; the wait itself. |
| `isolatedServer` (worker option), `appServer` (worker fixture), `startIsolatedServer(options, parallelIndex)` | An app server per worker on `portBase + parallelIndex`, with `prepare`'s environment, `baseURL` pointed at it and its process group stopped with the worker; start timeout 120 s by default (`ISOLATED_SERVER_START_TIMEOUT_MS`). |
| `softurePlaywrightUse({ blockHosts?, chromiumPath? })`, `hostResolverRules(hosts)` | The `use.launchOptions` above, and the Chromium flag that blocks the hosts. |
| `randomClientAddress()`, `clientAddressHeaders(address?)`, `CLIENT_ADDRESS_HEADER` | A random address in 198.18.0.0/15 (reserved for tests) in `cf-connecting-ip`, the header `@softure-ai/security` keys rate limits on, so every test gets its own buckets. |
| `openPageAsNewClient(browser, options?)` | A page in a new context with its own address: a second visitor with no cookies. |
| `registerAccount(page, { copy, email, password, path?, landingPath? })` | Registers through auth's form (consent ticked with `tickCheckbox`) and waits for `/account`. `copy` is `authMessages.<locale>` of `@softure-ai/auth`; `landingPath: null` skips the check. |
| `logIn(page, { copy, email, password, path?, landingPath? })` | Opens `/login`, logs in and waits for `/account`. |
| `signInPerFile({ copy, email?, password?, registerPath?, loginPath?, landingPath? })` | One account per test file: `account.signIn(page)` registers it through the form the first time and logs it in after that. The default `email` is a fresh `uniqueEmail("e2e")` and the password random, so files (and the workers of a `fullyParallel` file) never share an account; a failed registration is retried by the next `signIn`. |
| `tickCheckbox(checkbox, { timeout? })` | Ticks a checkbox and asserts it is checked; a ticked box stays ticked. Works on a native input that is transparent, clipped (`sr-only`) or covered by a custom box, where `locator.check()` stops on "intercepts pointer events"; a disabled box fails. |
| `submitLogin(page, { copy, email, password })` | Fills and submits the login form already on the page and waits for the action's whole answer (a redirect's streamed landing render included, or the request's end when the page leaves first) and for the form to settle; asserts nothing. |
| `uniqueName(prefix)`, `uniqueEmail(prefix, domain?)` | Names no other test, worker or run produces (`example.com` addresses), so cleanup finds exactly its own rows. |
| `withDatabase(open, work)` | Opens a connection (a `@softure-ai/db` `createDatabase` call), runs `work`, closes it whatever happens. |
| `createTestDatabaseClient(url, { max? })` | A raw client on the integration database (a `pg` pool, 2 connections by default): `query(statement, params?)` returns rows and fails with `Test database query failed: <statement>` (the driver error as `cause`); `countRows(table, where?)` counts rows whose columns equal `where` (`null` is `IS NULL`; plain identifiers only, values bound); `close()` ends the pool once. `pg` is an optional peer dependency, loaded only here. |
| `waitFor(probe, { description, timeoutMs?, intervalMs? })` | Polls until `probe` returns a value and returns it; retries through errors; the timeout error names `description` and carries the last error as `cause`. |
| `selectField(scope, name)`, `chooseOption(field, value)`, `readSelectedValue(field)` | The `@softure-ai/ui` `Select` (a combobox button, not a native `<select>`), found by its form field name. |
| `listRow(scope, text)` | A list row that is not an option of an open select with the same text. |
| `followLink(page, link, { expectedOrigin })` | Clicks a link that must stay on the host, or, for an image built with production origins, checks the `href` and opens the same path on the host under test with the page as `Referer`. |
| `readHref(link)` | The `href` of a link; fails naming the link when it has none. |
| `expectPageStatus(page, path, status)` | Opens `path` and checks the document status (a closed page answers 404). |
| `expectFieldPresent(page, name, because)`, `expectFieldAbsent(page, name, because)` | A form field present once, or absent from the DOM (not just hidden: a hidden field is still submitted). |
| `shown(locator)`, `SHOWN_SELECTOR` | The locator without elements of React's hidden streamed copy of the page (a `[hidden]` segment with an `S:` id); CSS-hidden elements and the app's own `[hidden]` containers still match. |

**Page-level locators see only the shown page.** While Next streams a page, a late Suspense boundary waits in
`<div hidden id="S:0">` until React swaps it in, so for a moment the streamed part is in the DOM twice. A page-level
`page.locator(…)`, `getByText`, `getByLabel`, `getByPlaceholder`, `getByTestId`, `getByAltText` or `getByTitle` then
matches both copies and fails strict mode ("resolved to 2 elements") or reads the hidden one. Wrap it in `shown`; the
package's own helpers that build a locator on a page (`selectField`, `listRow`, the field assertions, the auth forms,
`expectTouchTargets`) already do. `getByRole` skips `hidden` subtrees by itself, and a locator chained from a shown
one stays inside it. Only React's segments (`[hidden]` with an `S:` id, or holding one in a hidden table) are left out:
fields inside the app's own `[hidden]` containers (a wizard step, `<fieldset disabled hidden>`) still match.
`@softure-ai/config`'s ESLint preset enforces the wrap in the fixtures' test files (`softure/shown-locators`).

```ts
await shown(page.getByLabel("Name")).fill("Ada");
await expect(shown(page.locator('[data-state="saved"]'))).toHaveCount(1);
```

**Server actions settle before navigation.** A click that starts a Next.js server action followed by `page.goto`
cancels the action, and the test then checks a state the action never wrote. The package's `test` makes `goto`,
`reload`, `goBack` and `goForward` of every page in the test's context wait until each pending server action (a POST
with a `Next-Action` header) has finished or failed. A wait longer than 30 s fails the navigation naming the pending
action instead of hanging. A test that cuts an action off on purpose turns it off, or sets its own bound:

```ts
test.use({ settleServerActions: false }); // or { timeout: 60_000 }
```

`trackServerActions(context, { timeout? })` does the same for a context an app opens itself and returns
`{ pending(), settle(), dispose() }`.

**Navigations return once the page is interactive.** `goto` returns at `load`, but React takes a Next.js page over
later, and in rare cases it first throws the server's HTML away and builds the whole page again (react/react#37321, a
false error #418 when hydration starts while the browser still parses the streamed HTML). A click right after the
navigation then lands on a node that is about to go: Playwright reports it done, and the test waits for a navigation
that never starts. The package's `test` makes `goto`, `reload`, `goBack` and `goForward` return only once the page is
interactive: on a page with `__next_f` in `window` (the App Router), once Next.js has added `next-route-announcer`,
which it does after React's first commit. Other pages do not wait, nor does a navigation with `waitUntil: "commit"`.
A Next.js page that does not get there within 30 s fails the navigation naming the page. Pages of contexts the test
opens through `browser.newContext()` or `browser.newPage()` (`openPageAsNewClient` too) get the same navigations,
server-action settling included:

```ts
test.use({ settleHydration: false }); // or { timeout: 60_000 }
```

`trackHydration(context, { timeout? })` does the same for a context opened outside the test, and
`waitForInteractive(page)` is the wait on its own.

**An app server per worker.** A suite that runs `fullyParallel` against one `next start` on one database lets the
background work one test starts (a scan, a mail job) change the pages and rows another test is checking. The worker
option `isolatedServer` gives every Playwright worker its own server: the worker runs `prepare` (which builds its own
database and returns the environment the server needs), starts the app on `portBase + parallelIndex`, waits for
`healthPath` (any status below 500; redirects count) and points `baseURL` (so `page`, `context` and `request`) at it.
The server's whole process group stops when the worker ends. The tests of one worker run one after another, so no
other test races them.

```ts
// playwright.config.ts
import { defineConfig } from "@playwright/test";
import type { IsolatedServerWorkerFixtures } from "@softure-ai/testing/playwright";
import { prepareWorkerDatabase } from "./e2e/worker-database";

export default defineConfig<object, IsolatedServerWorkerFixtures>({
  fullyParallel: true,
  workers: 4,
  use: {
    isolatedServer: {
      portBase: 3200,
      start: ["npx", "next", "start"],
      // e.g. CREATE DATABASE app_e2e_<n> from a migrated template; returns { DATABASE_URL }
      prepare: ({ parallelIndex }) => prepareWorkerDatabase(parallelIndex),
      healthPath: "/login",
    },
  },
});
```

The app is built once before the run (`next build`); drop the config's `webServer`. A test reads its worker's server
through the `appServer` worker fixture (`{ baseURL, port, parallelIndex, env }`, `env` with what `prepare` returned),
for example to open the worker's database: `createTestDatabaseClient(appServer.env.DATABASE_URL)`. A taken port fails
the worker naming it (a server from an earlier run is not health-checked by mistake), and a server that exits while
starting fails at once with the tail of its output. `startIsolatedServer(options, parallelIndex)` is the same start as
a plain function, for an app with fixtures of its own; its result has `stop()`.

**A database client and an account per file.** A test that checks what the app wrote opens a raw client next to
the browser; a file whose tests need a signed-in user but are not about registration shares one account:

```ts
import { authMessages } from "@softure-ai/auth";
import { createTestDatabaseClient, expect, signInPerFile, test, withDatabase } from "@softure-ai/testing/playwright";

const account = signInPerFile({ copy: authMessages.en });
const openDatabase = () => createTestDatabaseClient(process.env.DATABASE_URL ?? "");

test("a saved entry is stored once", async ({ page }) => {
  await account.signIn(page);
  // … save the entry through the UI …
  const count = await withDatabase(openDatabase, (db) => db.countRows("app.entries", { author_email: account.email }));
  expect(count).toBe(1);
});
```

**Factories.** Rows that belong to a module (an account, an entitlement) are written by that module's
own `testing` export, which knows its schema and invariants (`@softure-ai/mailing/testing` reads the
fake outbox, for example). This package keeps what every app shares: unique names, `withDatabase` and the raw test database client.

### Installed app and phone checks

An installable app checks what a phone user sees: the app opened from the home screen, the status bar and the home
indicator over the page, a slow network and CPU, no network at all, and controls a finger can hit. The helpers that
need CDP (`emulateSafeAreaInsets`, `throttleLikePhone`) are Chromium only and fail naming the helper on another
browser; the rest work in every browser.

```ts
import {
  emulateInstalledApp,
  emulateSafeAreaInsets,
  expect,
  expectClearOfSafeAreaInsets,
  expectLoadWithin,
  expectTouchTargets,
  expectWorksOffline,
  IPHONE_SAFE_AREA,
  shareToApp,
  test,
  throttleLikePhone,
} from "@softure-ai/testing/playwright";

test.use({ viewport: IPHONE_SAFE_AREA.viewport, hasTouch: true, isMobile: true });

test.beforeEach(async ({ context, page }) => {
  await emulateInstalledApp(context);
  await emulateSafeAreaInsets(page, IPHONE_SAFE_AREA.insets);
});

test("the installed app keeps its bars clear of the status bar and the home indicator", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Install" })).toHaveCount(0);
  await expectClearOfSafeAreaInsets(page.getByRole("navigation").getByRole("link"), IPHONE_SAFE_AREA.insets);
  await expectTouchTargets(page.getByRole("navigation"));
});

test("the start page loads within 3 s on a slow phone", async ({ context, page }) => {
  await throttleLikePhone(context, page, "SLOW_4G");
  await expectLoadWithin(page, "/", 3000);
});

test("a link shared from another app opens its import", async ({ page }) => {
  const { status } = await shareToApp(page, { action: "/share", fields: { text: "Look https://youtu.be/x1" } });
  expect(status).toBe(303);
  await expect(page.getByRole("heading", { name: "Importing" })).toBeVisible();
});

test("the app opens offline", async ({ page }) => {
  await expectWorksOffline(page, { path: "/", answer: page.getByRole("heading", { name: "Today" }) });
  await expectWorksOffline(page, { path: "/", offlinePath: "/never-visited", answer: page.getByText("You are offline") });
});
```

| Export | What it does |
| --- | --- |
| `emulateInstalledApp(contextOrPage)` | An init script: iOS's `navigator.standalone` is `true` and `display-mode` reads `standalone` in `matchMedia` and in same-origin style sheets, added later ones included (Chromium's CDP cannot emulate `display-mode`, so the script rewrites the media conditions; cross-origin sheets keep their own answer). Call it before the page opens. |
| `emulateSafeAreaInsets(page, insets)`, `IPHONE_SAFE_AREA` | Sets `env(safe-area-inset-*)` over CDP (the page needs `viewport-fit=cover`). `IPHONE_SAFE_AREA` is an iPhone in portrait: viewport 390 × 844, insets 47 top and 34 bottom. Chromium only. |
| `expectClearOfSafeAreaInsets(controls, insets, { colorSchemes? })` | No visible element of the locator overlaps an inset band, checked in light and dark by default (the scheme goes back to the context's after). Reads the current scroll position: the fixed bars are what it is for. The failure lists each element, its position, the band and the scheme. |
| `throttleLikePhone(context, page, profile?, { cpuSlowdown? })` | The phone's network (`"SLOW_4G"` by default, `"FAST_4G"` or a `{ latencyMs, downloadThroughput, uploadThroughput }` in bytes per second) and a 4× slower CPU over CDP; returns `{ release() }`. Chromium only. |
| `PHONE_NETWORK_PROFILES`, `PHONE_CPU_SLOWDOWN` | Chrome DevTools' "Fast 4G" and "Slow 4G" presets, and Lighthouse's mid-range phone CPU slowdown (4). |
| `expectLoadWithin(page, path, budgetMs, { event? })` | Opens `path` and asserts navigation timing reached `load` (or `domcontentloaded`) within the budget; returns the measured ms. |
| `expectWorksOffline(page, { path, answer, offlinePath?, timeout? })` | Opens `path`, waits until a service worker controls the page (reloading once for a worker that does not claim its first page), goes offline, reloads (or opens `offlinePath`) and expects `answer` visible; back online whatever happens. |
| `shareToApp(page, { action, fields?, files?, method? })` | Shares to the app the way Android's share sheet does (Web Share Target): a `GET` opens `action` with `fields` as its query; with `files` (`{ field, name, mimeType, buffer }`) a `POST` of `multipart/form-data`, fields first, with the page's cookies, then the page opens where the route redirected. Resolves `{ status, location }`: the route's own status (303 when it redirects) and where it sent the page (null without a redirect). |
| `expectTouchTargets(scope, { minSize?, controls? })`, `TOUCH_TARGET_PX`, `TAPPABLE_SELECTOR` | Every visible tappable control (links, buttons, form controls, their ARIA roles) in a page or locator is at least 44 × 44 px, the themes' touch target; `controls` checks a locator of your own. The failure lists each control with its size. |

## Source guards

`@softure-ai/testing/guards`, for the architecture tests of a package or an app: rules no linter states,
checked over the source files. Visible text is read with the TypeScript parser, so `typescript` (an
optional peer dependency) must be installed.

TypeScript 7.0 ships no compiler API, so the guards need TypeScript 6 (`>=5.0.0 <7.0.0`). An app on TypeScript 7
keeps `tsc` from 7 and installs the API side by side, as the TypeScript 7.0 announcement recommends:

```json
{
  "devDependencies": {
    "@typescript/native": "npm:typescript@^7.0.2",
    "typescript": "npm:@typescript/typescript6@^6.0.2"
  }
}
```

```ts
import { join } from "node:path";
import { collectVisibleTexts, findForbiddenPhrases, findInlineCopy, findRawColors, readSourceFiles } from "@softure-ai/testing/guards";
import { expect, it } from "vitest";

const sources = readSourceFiles(join(import.meta.dirname, "../src"), { dirs: ["ui", "next"] });

it("has no raw colour literal", () => expect(findRawColors(sources)).toEqual([]));
it("has no inline copy", () => expect(findInlineCopy(sources)).toEqual([]));
it("speaks the product's language", () => {
  const texts = collectVisibleTexts(readSourceFiles(join(import.meta.dirname, "../app")));
  expect(findForbiddenPhrases(texts, ["free trial", /\bsubscri/i], { exempt: ["legal/terms.tsx"] })).toEqual([]);
});
```

A failure lists every hit with its file and line, so one run shows all of them.

`readSourceFiles` reads only `.ts` and `.tsx` without tests by default. A guard that moves onto it from
its own walker and used to see `.css`, `.mts` scripts or test files must pass `include` (for example
`/\.(?:tsx?|mts|css)$/`), or it silently checks fewer files than before.

| Export | What it does |
| --- | --- |
| `readSourceFiles(root, { dirs?, include?, skipDirs?, recursive? })` | `{ file, source }` for the `.ts` and `.tsx` files under `root` (or its `dirs`), tests and `node_modules` left out, sorted by path; `file` is relative to `root`. A missing folder throws. |
| `findRawColors(files)`, `RAW_COLOR` | Lines with a hex colour or a CSS colour function, as `file:line: text`. |
| `findLines(files, pattern)` | Lines that match any pattern, in the same form. |
| `readImports(source)` | Module specifiers of static, side-effect, re-export and literal dynamic imports. |
| `collectVisibleTexts(files, { copyAttribute? })` | `{ file, line, attribute, text }` for every JSX text, string child (`{"Save"}`) and literal value of a copy attribute (`DEFAULT_COPY_ATTRIBUTE`: the ARIA texts, `title`, `placeholder`, `alt`, `label`, `*Label`). |
| `findInlineCopy(files, { copyAttribute? })` | The visible texts with a letter: copy written into markup instead of coming from messages or props. |
| `findForbiddenPhrases(texts, phrases, { exempt? })` | The texts that hold a phrase (a string as whole words, ignoring case; a RegExp as written), each with the phrase; `exempt` files by path end or RegExp. |
| `collectStringLiterals(files)` | The string and template literals in code (JSX attribute values too), in the shape of `collectVisibleTexts`, so `findForbiddenPhrases` checks plain `.ts`; module specifiers, directives, literal types and property names left out. |
| `stripComments(source, { syntax? })` | The source with comments blanked to spaces, line breaks kept, so `file:line` stays right. TypeScript is parsed (`tsx` by default, `ts` for `<T>x` casts): `//` in a string, a URL, a regex or JSX text stays. `syntax: "hash"` blanks `#` comments (YAML, shell) outside quotes. |

### Next.js server actions

`@softure-ai/testing/guards/next` checks the rules every Next.js app on SOFTURE packages follows for
server actions. Each rule takes the files from `readSourceFiles` and returns `file:line: message` for
every hit; `findServerActionProblems` runs all six, sorted by file and line.

```ts
import { join } from "node:path";
import { readSourceFiles } from "@softure-ai/testing/guards";
import { findServerActionProblems } from "@softure-ai/testing/guards/next";
import { expect, it } from "vitest";

const sources = readSourceFiles(join(import.meta.dirname, ".."), { dirs: ["app", "lib"] });

it("keeps the server-action rules", () => {
  expect(findServerActionProblems(sources, { aliases: { "@/": "" } })).toEqual([]);
});
```

| Export | Rule |
| --- | --- |
| `findNonAsyncServerExports(files)` | 1. A `"use server"` module exports only async functions (types pass). `export { name }` is checked against the local declaration; a re-export from another module cannot be proven and is reported. |
| `findUnguardedRevalidation(files)` | 2. `revalidatePath` / `revalidateTag` / `updateTag` from `next/cache` run in a success branch: inside an `if`/`else`, a `case`, `?:`, `&&`, `\|\|` or `??`; after an earlier `if` that exits (`return`, `throw`, `redirect()`, `notFound()`); or after an `await` in the same `try` block. Reported before any such check and in `catch` or `finally`. A sync function (a refresh helper) passes; its callers are not followed. |
| `findRequestApisInImplementations(files, { implementation?, requestApis? })` | 3. Implementation modules import no request-scoped API: `cookies`, `headers`, `draftMode` from `next/headers`, `connection` from `next/server` (`DEFAULT_REQUEST_APIS`), plus an app's own wrappers through `requestApis`. |
| `findImplementationsWithoutDatabase(files, { implementation?, databaseName? })` | 4. Every function an implementation module exports takes the database handle (`database` or `db`, `DEFAULT_DATABASE_NAME`) as a parameter, a destructured option, or a member of its options type declared in the same file. |
| `findClientValueImports(files, { implementation?, aliases? })` | 5. No value from a `"use client"` module in server code (`"use server"`, implementation modules, files importing `server-only`); other files without `"use client"` may import components, so there only names that are not component-shaped (`MAX_ITEMS`, `formatDate`) are reported. Type imports pass. Relative specifiers and `aliases` (`{ "@/": "" }`) are resolved among the given files. |
| `findErrorDetailsInRedirects(files, { params? })` | 6. A `redirect` / `permanentRedirect` from `next/navigation` sets no `error`, `message`, `reason` or `details` parameter (`DEFAULT_ERROR_PARAMS`) to free text: a literal that is not code-shaped, or an expression with `.message`, `.stack`, `String(…)`, `JSON.stringify(…)` or `.toString()`. A code from a variable passes. |
| `findServerActionProblems(files, options)` | All six; the options of each rule, with `errorParams` for rule 6. |

`implementation` is a RegExp over `file` that names the layer receiving `database` and `now`; the default
(`DEFAULT_IMPLEMENTATION`) matches files named `do-*` or `manage-*`. The rules read one file's syntax
without types: a call through a variable or a helper in another file is not followed.

## Limitations

- `dom: true` defines `test.projects`; an app that defines projects of its own gets both lists, so it adds the
  `dom` project to its own instead (`softureVitestConfig({ dom: true }).test.projects`).

- Node only: the setup reads `process.env`.
- `isolatedServer` stops the server's process group with a negative pid: POSIX only (Linux, macOS).
- The zone is pinned when the setup runs. A module loaded earlier that cached a formatter or a computed
  date keeps what it computed in the earlier zone; `pinTestTimeZone()` in the config avoids that.
- Code that captured `Date` before the setup ran (a module loaded earlier) keeps the real clock.
