# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/testing`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`testing@x.y.z`).

## Unreleased

- `@softure-ai/testing/bench`: `startCollectionWatch` writes its file synchronously every time, so `stop()` no longer
  throws ENOENT when it meets a periodic write still in flight, and no older report lands after the final one (#2158).

## 0.14.1

- `@softure-ai/testing/bench`: the benchmarked server joins its memory control group through a script shipped with the
  package (`src/bench/join-group.sh`, exported as `JOIN_GROUP_SCRIPT`) instead of an inline `sh -c` command (#2109).
  Same behaviour: the process writes its own pid to the group and execs the server, which keeps its pid.

## 0.14.0

- `@softure-ai/testing/bench` reports how the server stayed inside its memory (#2111):
  `startBenchServer({ collections: true | { pauseThresholdMs?, preload? } })` loads the watch preload
  `@softure-ai/testing/bench/collections-preload`, which counts the server's short and full garbage collections, their
  time, the longest pause and the pauses over the threshold (default 50 ms) from its `gc` performance entries.
  `readCollections()` answers the numbers (final once `stop()` returned); `runBench` prints
  `Server collections: ...` under the memory lines, keeps `collections` in the JSON report and prints the line beside a
  kill for memory. Without `collections` the server starts as before.
  - Migrate: an app's own `gc` observer preload and its report line can go.

## 0.13.0

- `@softure-ai/testing/bench` measures the first byte, conditional requests and HTTP writes, and names a request
  without an answer (#2090):
  - `startBenchServer().request` answers `firstByteMs` (the time until the response's head) and `headers`;
    `benchRoutes` and `benchRequests` record `firstByteColdMs` / `firstByteWarmMs` (or `firstByteMs`), budget metrics
    of the same names, printed as columns only when measured.
  - `benchRequests` scenario `request(client)`: the request built untimed before every request, with `expectStatus`;
    `withCurrentCopy({ path, init? })` reads the `ETag` and sends `If-None-Match`, expecting `304`. A scenario whose
    requests all expect a status is exempt from the 1 ms sample guard.
  - A rejected request fails as a `BenchFailure`: section, scenario, method and path, the cause's code and message,
    and whether the server's process runs (`readProcess()` on the server, `BenchClient.readProcess?`).
  - `benchRequests` scenario `prepare` / `setup` before the checked call and each sample; with a journal every sample
    is undone and `rows` measured.
  - Migrate: an app's own `fetch` wrapper for the first byte, its untimed ETag request and its rejection handling can
    go.

## 0.12.0

- `@softure-ai/testing/bench` measures every write and every worker job (#2084):
  - `openUndoJournal(client, { schemas?, exclude?, folders? })`: row triggers journal every changed row of a local
    Postgres; `undo()` replays it backwards with `session_replication_role = replica`, puts sequences and folders
    back; `settle()`, `countWrittenRows()`; `finish()` names the tables whose content differs from the start. A
    journal a killed run left is undone on the next open. `runBench({ journal })` finishes it and exits 2 on a
    difference.
  - `benchWrites` with a journal: one checked call outside the measurement (`check(answer)`, a `Response` read in
    full), a scenario that wrote no row fails (`writes: false` for a read), `prepare` as SQL, `setup`, every sample
    undone, `rows` measured, every scenario's failure reported together.
  - `benchJobs({ jobs, run, bookkeepingTables?, timeoutMs? })`: a job queued by the app's call and run with its
    `runDueJobs`, with time, statements and rows; a job that does not succeed fails with the logged error.
  - `Measurement.rows`, budget metric `rows`, a `rows` report column.
  - `startBenchServer({ memoryLimitMb })`: the server in a control group with the limit (cgroup v2, then v1), the
    peak and out-of-memory kills in the report (a kill exits 1); without a group `--max-old-space-size` and a line
    that says the kernel enforced nothing.
  - `benchBrowser` `menu`: the button that opens a phone's menu sheet, tapped before the link.
  - Migrate: an app's own journal, file snapshot, restore, proven writes, job section and memory limit can go.

## 0.11.0

- `@softure-ai/testing/bench` measures the rest of an app's surface (#2072):
  - `benchRequests({ section, requests: [{ name, path, init?, check? }], cookie?, touch? })`: any request the client
    can send (a tool endpoint's `POST`, a server action) with cold and warm times, statements and bytes. `check(body)`
    reads one call made before the measurement and fails the section when it returns a message or throws (a tool's
    `isError`, an action's refusal). `client.request(path, { readBody: true })` returns the body as `body`.
  - `benchBrowser({ section, device: "desktop" | "phone", cpuSlowdown?, scenarios, cookie?, startPath?, isDrawn?,
    executablePath?, touch? })`: what the person sees, in Chromium through Playwright (an optional peer, loaded only
    when the section runs). Per run a new context with an empty cache and the processor slowed (default 4x on a
    phone): `coldMs` is a full load to the drawn screen, `bytes` the script and style it transferred, `warmMs` a tap
    on the screen's link from `startPath` to the drawn screen. Drawn by default: the address matches and nothing is
    `aria-busy` for two frames, checked by a function, which a strict Content-Security-Policy does not refuse.
  - `startBenchServer` returns `pid`, `readPeakMemoryMb()` (peak resident memory of the server and its descendants,
    found by parent pid) and `pinnedCpus`, and takes `cpus` (pinned with `taskset` where available) and
    `neighbours: { cpus, count? }` (busy processes stopped with the server). The report prints `Server peak memory`
    and `--json` carries `peakMemoryMb`.
  - `readServerActionIds(buildDir)` maps `<file>#<export>` to a server action's id from the build's
    `server-reference-manifest.json`; `serverActionRequest({ id, page, args?, cookie? })` builds its request.
  - Migrate: an app's own POST section, browser section, server pid lookup and action id reader can go.

## 0.10.0

- New `@softure-ai/testing/pg`: SQL statement counts of a node-postgres process (#2050). `installStatementCounter()`
  counts every statement on `pg.Client.prototype.query` (pool queries, a transaction's statements, `begin` and
  `commit`) and returns a reader of the cumulative total. The preload `@softure-ai/testing/pg/preload` (`node
  --import`) does the same in a spawned server, answers `readProcessStatements(child)` over IPC and exits when its
  parent disconnects. `pg` is resolved from the working directory unless passed.
  - Migrate: an app's own `pg` statement counter and preload can go.
- New `@softure-ai/testing/bench`: a benchmark runner with budgets as data (#2051). `runBench(config, argv)` checks
  the database is a local Postgres, optionally builds, starts the production build with the statement counter
  preloaded (`startBenchServer`), runs route, write and call sections (cold and warm through the app's `touch()`), restores
  the account and compares row counts, prints one table with the CPU reference (or `--json`) and returns 0 (budgets
  hold), 1 (exceeded) or 2 (could not measure). Options: `--only`, `--runs 1-4`, `--report-only`, `--json`, `--build`,
  `--port`. A sample under 1 ms fails its section. `assertBenchCoverage` is a guard for the unit suite: every write
  handler, tool or route has a scenario or a named reason for none.
  - Migrate: an app's own generic `scripts/perf/` files (budgets, stats, report, server, local database, options, run)
    can go; its seed, routes, scenarios and budget values stay.

## 0.9.0

- `test` makes `page.goto`, `reload`, `goBack` and `goForward` return only once a Next.js page is interactive (#1960):
  on a page with `__next_f` in `window`, once `next-route-announcer` is in the document (Next.js adds it after React's
  first commit). Before, they returned at `load`, and when React threw the server's HTML away and built the page again
  (react/react#37321, a false error #418) a click right after the navigation was lost. A Next.js page that does not get
  there within 30 s fails the navigation naming the page; `waitUntil: "commit"` does not wait.
- Contexts a test opens through `browser.newContext()` or `browser.newPage()` (and `openPageAsNewClient`) now settle
  their navigations like the test's own: server actions and hydration.
- New `trackHydration(context, { timeout? })`, `waitForInteractive(page, { timeout? })` and `HYDRATION_TIMEOUT_MS`.
  - Migrate: nothing. A test that clicks before hydration on purpose sets `test.use({ settleHydration: false })`; an
    app's own wait for `next-route-announcer` after `goto` can go. Users can lose such a click too: react/react#37835
    is the proposed React fix, to be noted here once a Next.js release carries it.

## 0.8.4

- Dependencies (#1865): `@playwright/test` peer ^1.66.1.

## 0.8.3

- Dependencies (#1774): `@playwright/test` peer ^1.66.0.

## 0.8.2

- Dependencies (#1692): `@playwright/test` ^1.65.2.

## 0.8.1

- `shown(locator)` leaves out only React's hidden streamed segments (#1668): `SHOWN_SELECTOR` is now
  `:not([hidden][id^="S:"] *):not([hidden] [id^="S:"] *)`, covering `<div hidden id="S:0">`, `<table hidden id="S:0">`
  and the table-body, row and column-group shapes. Before, it left out every `[hidden]` subtree, so a spec could not
  reach fields inside the app's own `hidden` containers (wizard steps, `<fieldset disabled hidden>`), and absence
  assertions on them passed vacuously.
  - Migrate: drop the `eslint-disable softure/shown-locators` blocks kept for fields in the app's own `hidden`
    containers and wrap those locators in `shown`.

## 0.8.0

- New `shown(locator)` (and `SHOWN_SELECTOR`, `:not([hidden] *)`) (#1661): the locator without elements inside a
  `[hidden]` subtree, so a page-level locator no longer matches React's hidden streamed copy of the page
  (`<div hidden id="S:0">`) while Next swaps a late Suspense boundary in. CSS-hidden elements still match.
- The helpers that build a locator on a page use it: `selectField`, `listRow`, `expectFieldPresent`,
  `expectFieldAbsent`, `registerAccount`, `submitLogin` (and `logIn`, `signInPerFile` through it) and
  `expectTouchTargets`' default controls. Before, they failed strict mode ("resolved to 2 elements") or counted the
  hidden copy during the swap.
  - Migrate: an app that carries its own `shown` can import this one; `@softure-ai/config` 0.3.0 adds the lint rule.

## 0.7.0

- New worker option `isolatedServer` on `test` (and `startIsolatedServer`): every Playwright worker runs `prepare`
  (its own database), starts its own app server on `portBase + parallelIndex`, waits for `healthPath`, points `baseURL`
  at it and stops the server's process group when the worker ends. The worker fixture `appServer` exposes the server
  and the environment `prepare` returned.
- `test` now makes `page.goto`, `reload`, `goBack` and `goForward` wait for pending Next.js server actions (a POST with
  a `Next-Action` header), so a navigation right after a click no longer cancels the action; a wait over 30 s fails
  naming the action. `trackServerActions(context)` does the same for a context of your own.
  - Migrate: nothing. A test that navigates away from an action on purpose sets `test.use({ settleServerActions:
    false })`. An app with its own worker server or action-settle fixture can drop it for these.

## 0.6.2

- `submitLogin` (and `logIn`, `signInPerFile` through it) no longer hangs when the page leaves for the landing page
  before the login action's body is in. 0.6.1 waited for `Response.finished()`, which Playwright never settles for a
  request the navigation cuts off, so such a sign-in ran into the test timeout; it now waits for the request to finish
  or fail.
  - Migrate: nothing.

## 0.6.1

- `submitLogin` (and `logIn`, `signInPerFile` through it) waits for the login action's whole response, body included,
  before it gives the busy submit button the expect timeout to clear. A login that redirects streams the landing page's
  server render in the body after the headers; under parallel e2e workers that render could take more than the 5 s
  expect timeout and fail the sign-in. The render now counts against the test timeout.
  - Migrate: nothing.

## 0.6.0

- `softureVitestConfig({ dom: true })` runs `*.dom.test.*` files in happy-dom (project `dom`) and every other test in
  node (project `node`), so an app unit tests a component's keyboard and focus behaviour instead of moving it to the
  e2e. New entries `@softure-ai/testing/vitest-dom-setup` (unmounts after each test) and `@softure-ai/testing/dom`
  (`renderWithUser`: `render` plus a `user-event` instance); new optional peers `happy-dom`,
  `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event`.
  - Migrate: nothing; an app that wants DOM tests installs the four packages and sets `dom: true`.

## 0.5.2

- `submitLogin` waits for the form to settle (no busy submit button) after the action's answer, not only for the
  answer: React resets a form action's fields when its render commits, which can come after the response, and a test
  that filled the form again in that gap had its password cleared, so the next submit never left the browser. Seen as a
  timeout in a test that logs in several times in a row on a loaded runner.
  - Migrate: nothing.

## 0.5.1

- The optional peer `typescript` is now `>=5.0.0 <7.0.0`: the source guards parse with the TypeScript compiler API,
  which TypeScript 7.0 does not ship. An app on TypeScript 7 installs `@typescript/typescript6` as `typescript` next
  to `@typescript/native` (see the README, "Source guards").

## 0.5.0

- `shareToApp(page, { action, fields?, files?, method? })` (#959): shares to the app the way Android's share sheet
  does (a `GET` with the fields as query, or a `POST` of `multipart/form-data` with the files and the page's cookies),
  then opens where the share route redirected; resolves the route's own `{ status, location }`.

## 0.4.1

- The content of 0.4.0, which was never published: its release stopped at the gates (ESLint ran out of memory in
  `release.yml`) before publishing, and a tag is never moved.

## 0.4.0

- Installed app and phone checks in `@softure-ai/testing/playwright` (#875): `emulateInstalledApp` (iOS
  `navigator.standalone` and `display-mode: standalone` in `matchMedia` and same-origin style sheets),
  `emulateSafeAreaInsets` with `IPHONE_SAFE_AREA` and `expectClearOfSafeAreaInsets` (light and dark),
  `throttleLikePhone` with `PHONE_NETWORK_PROFILES` (`FAST_4G`, `SLOW_4G`) and `PHONE_CPU_SLOWDOWN`, `expectLoadWithin`,
  `expectWorksOffline`, and `expectTouchTargets` with `TOUCH_TARGET_PX` and `TAPPABLE_SELECTOR`. The CDP helpers are
  Chromium only. Additive: nothing to migrate.

## 0.3.0

- `fakeFetch` records form bodies (#676): a call whose body is URL-encoded or multipart (a `URLSearchParams` or
  `FormData`, or a string sent with that content type) carries `form`, its fields in order as
  `{ kind: "text", name, value }` or `{ kind: "file", name, fileName, type, size }` (new type `FakeFetchFormField`).
  `body` keeps the encoded text. Additive: other calls have no `form` key.

## 0.2.0

- `fakeFetch(routes)`: a scripted fake `fetch` for code that takes an injected `fetch` (`requestJson`, API
  clients). Routes by method and exact URL or `RegExp`, in order or `repeat`; answers with `json`, `body`, `status`,
  `headers`, `throws` or a `delayMs` that respects `init.signal`; records each call (`method`, `url`, lower-case
  `headers`, `body`, `json`); an unmatched call rejects with its method and URL and fails `expectAllUsed()`, which
  also lists routes that never answered. Additive: an app can replace its own fakes one suite at a time by passing
  `api.fetch` where it passed its fake, and asserting on `api.calls` instead of `mock.calls` (#664).

## 0.1.5

- `createTestDatabaseClient(url, { max? })` in `@softure-ai/testing/playwright`: a raw client on the integration
  database for test setup and checks, with `query` (a failure names the statement and keeps the driver error as
  `cause`), `countRows(table, where?)` (identifiers checked, values bound, `null` as `IS NULL`) and `close`; it fits
  `withDatabase`. `pg` is a new optional peer dependency, loaded only when a client is created (#412).
- `signInPerFile({ copy, email?, password?, registerPath?, loginPath?, landingPath? })`: one account per test file;
  the first `signIn(page)` registers it through the form with `registerAccount`, later ones use `logIn`. An app drops
  its own per-file account helper (#412).
- New entry `@softure-ai/testing/guards/next`: the server-action rules an app kept in its own architecture tests,
  one function each, returning `file:line: message`: `findNonAsyncServerExports`, `findUnguardedRevalidation`,
  `findRequestApisInImplementations`, `findImplementationsWithoutDatabase`, `findClientValueImports`,
  `findErrorDetailsInRedirects`, and `findServerActionProblems` for all six. The layer naming, the database
  handle's name, request-scoped wrappers, import aliases and error parameters are options (#402).
- `stripComments(source, { syntax? })` in `@softure-ai/testing/guards`: comments blanked with line breaks kept,
  strings and URLs untouched (TypeScript is parsed), `#` comments for YAML and shell (#402).
- `collectStringLiterals(files)`: the string literals of plain `.ts` in the shape `findForbiddenPhrases` takes (#402).
- README: `readSourceFiles` reads only `.ts`/`.tsx` without tests by default; pass `include` for other files (#402).

## 0.1.4

- `test` and `expect` from `@softure-ai/testing/playwright`: Playwright's `test` with a `clientAddress` fixture, a
  fresh random address per test that `page`, `context` and `request` send on top of the configured
  `extraHTTPHeaders`, so `@softure-ai/security` rate limit buckets never leak between tests. An app replaces its
  `beforeEach(setExtraHTTPHeaders(clientAddressHeaders()))` with this import (#326).
- `softurePlaywrightUse({ blockHosts?, chromiumPath? })` for `playwright.config.ts`: launches the Chromium in
  `PLAYWRIGHT_CHROMIUM_PATH` and makes the listed hosts (the production domain) unresolvable with
  `--host-resolver-rules`. Also exported: `hostResolverRules` (#326).
- `softureVitestConfig({ timeZone?, inline?, setupFile? })`: the Vitest preset a Next.js app on SOFTURE packages
  copied by hand: `server.deps.inline` for `@softure-ai/*`, `server-only` and `client-only` as empty modules,
  `next/font/google` and `next/font/local` stubs, `pinTestTimeZone` and the clock setup file. Also exported:
  `softureStubsPlugin` (#326).
- New entry `@softure-ai/testing/guards` for architecture tests: `readSourceFiles`, `findRawColors`, `findLines`,
  `readImports`, `collectVisibleTexts`, `findInlineCopy` and `findForbiddenPhrases` (a product vocabulary guard).
  `typescript` and `vitest` are new optional peer dependencies (#326).

## 0.1.3

- The `vitest-setup` file pins the process to a time zone with a negative offset (`America/New_York`), so code that
  forgets an explicit `timeZone` gets a wrong date instead of passing in UTC or the machine's zone. `TEST_TZ` picks
  another zone; an unknown name fails the run. A behaviour change for apps that list the setup file: tests that
  relied on the machine's zone now run in New York (#251).
- `pinTestTimeZone(timeZone?)` for the top of `vitest.config.*`: pins the zone in the main process, so it holds in
  the `threads` and `vmThreads` pools too, where the setup file cannot switch zones and now fails with a message
  naming this fix. Also exported: `pinTimeZone`, `readTestTimeZone`, `DEFAULT_TEST_TIME_ZONE` (#251).

- `registerAccount` ticks the consent box with the new `tickCheckbox`, so a form whose native checkbox is visually
  hidden under a custom box (`sr-only`, `opacity-0`) registers instead of stopping on "intercepts pointer events"
  (#245).
- `tickCheckbox(checkbox, { timeout? })` exported from `@softure-ai/testing/playwright` for an app's own forms: ticks
  the box, leaves a ticked one ticked, fails on a disabled one.

## 0.1.2

- README: `setupFiles` takes the bare specifier `@softure-ai/testing/vitest-setup`.
