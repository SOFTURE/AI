# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/observability`. When an app has run a
version in production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.8.20

- **A query that waits for a pooled client stays in its own request's trace.** With connect spans off, the `pg`
  instrumentation handed the callback of `Pool.prototype.connect` on without the caller's context. When every client
  was busy, `pool.query()` got its client from another request's `release()`, and the query span became a child of
  that other request: per-request query counts read from traces mixed two requests. The callback is now bound to the
  caller's context; connect spans stay off.
  - Migrate: nothing.
- The stack a `warn` or `error` call prints in `full` mode escapes line breaks in its `name: message` header, as the
  log line already did, so an error message cannot forge a console line. The header is matched exactly, so a message
  holding a line that looks like a stack frame is escaped too; a stack that does not start with it is printed as one
  escaped line. The frames are printed as before.
  - Migrate: nothing.
- Attribute keys on the console line escape line breaks, as values and the message do.
- Only frame lines may follow the matched stack header; a stack with any other line after it (a message cut after the
  stack was taken) is printed as one escaped line, and in `label` mode records no frames.
- An error whose `stack` is not a string (`null`, set by hand) is logged without a stack instead of throwing.

## 0.8.19

- **`errorDetails: "label"` now reaches the errors other libraries record on spans.** Next.js records a failed
  render's exception on its route span and copies the message into the span status, so label mode kept the message
  out of the logs but not out of the traces. In label mode a recorded exception is now its type, label and app
  frames, and an `ERROR` status carries the label (or no message). Query spans keep their SQLSTATE status; `full`
  mode is unchanged. README "Errors and personal data".
  - Migrate: nothing.
- The console line's `error=` text escapes line breaks, as the message already did.
- **Next.js fetch spans no longer carry the query string in their name.** Next.js names a server-side `fetch` span
  `fetch GET <full URL>` and repeats it in `next.span_name`; 0.8.18 cut only `url.full`. The span's name and
  `next.span_name` now lose the query as well. README "Incoming requests".
  - Migrate: nothing. A trace query on the query part of a fetch span's name matches nothing from now on.

## 0.8.18

- **Outgoing request spans no longer carry the query string.** A client span for an outgoing `fetch` or `node:http`
  request exported its full URL with the query, and a query can carry an API key or a token. The span now ends with
  `url.full` (and the legacy `http.url`) cut before the `?` and `url.query=REDACTED`, as server spans do. README
  "Incoming requests".
  - Migrate: nothing. A trace query that matched on the query part of an outgoing URL matches nothing from now on.
- **The page timings route stops reading a report at 16 KB.** `createPageTimingsRoute` trusted `content-length` and
  otherwise read the whole body before measuring it, so a chunked body (or a length header that is not a number) was
  buffered in full. The body is now read chunk by chunk and the stream cancelled once it passes 16 KB; the answer is
  413 as before.
  - Migrate: nothing.
- **A failed query's span status no longer carries the server's error message.** `instrumentation-pg` wrote the
  driver's message into the span status, and a PostgreSQL message can quote a value the query was given. The status
  now reads `PostgreSQL error (code: <SQLSTATE>)`. README "Database queries".
  - Migrate: nothing. A trace query that matched on the text of a query span's status message matches only the code.

## 0.8.17

- Dependencies (#1865): the OpenTelemetry SDK 3.2 line (`@opentelemetry/core`, `resources`, `sdk-trace`, `sdk-logs`,
  `sdk-metrics`, `context-async-hooks` ~3.2.0), the OTLP exporters and `instrumentation`/`instrumentation-http` ~0.303.0,
  `instrumentation-pg` ^0.80.0, `instrumentation-runtime-node` ~0.40.0, `instrumentation-undici` ~0.37.0.

## 0.8.16

- **Next.js server spans no longer carry the query string.** Next.js's own server span keeps the request's query in
  the legacy `http.target` (e.g. `/?place=...&_rsc=...`), so whatever an app put in its URL reached the trace store.
  The span now ends with `http.target` cut to its path and `url.query=REDACTED`, as `node:http` spans do, whether
  `traces.stableHttpAttributes` is on or off. README "Next.js".
  - Migrate: nothing. A trace query that matched on the query part of `http.target` matches nothing from now on.

## 0.8.15

- **Query spans carry their row count.** With `instrumentations: { pg: true }` every query span records
  `db.response.returned_rows` (`rows.length`, summed over a multi-statement query; `rowCount` only for a result
  without rows), never the rows themselves. README "Database queries".
- **`traceStage` and `traceStageSync` span the stages of a request** (root entry): an active span per stage, so its
  queries nest under it, with `stage.outcome` (`ok`, `refused` for `{ ok: false }`, `error`, `control_flow` for a
  Next.js redirect or not-found), `stage.items` for a returned list, and an error recorded by its class only. README
  "Stages of a request".
  - Migrate: nothing. An app with its own stage helper can replace it with `traceStage` and drop its copy.

## 0.8.14

- **0.8.13 again, published.** The 0.8.13 release stopped at the test gate (an unrelated `mcp-access` test
  on master, fixed since) before anything was published, and a tag is never moved, so the same change ships as
  0.8.14.
  - Migrate: nothing.

## 0.8.13 (not published)

- **The browser's page and screen load timings, through the app.** `@softure-ai/observability/browser`
  `startPageTimings({ url, routes, isSettled? })` measures each hard load (`ttfb`, `fcp`, `load`) and each screen
  change inside the app (link click, back or forward, or `markNavigation`, to the first painted frame where
  `isSettled` holds) and sends batches by `sendBeacon`, labelled by route pattern and device kind.
  `createPageTimingsRoute({ routes, isAllowed, limit? })` (`/next`) validates them and records the histogram
  `browser.page.timing` (s) by `route`, `device` and `timing`. README "Browser page timings".
  - Migrate: nothing. To measure, mount the route and start the reporter in a client component (README).

## 0.8.12

- **Database queries in the trace, and each request's data-read time.** `instrumentations: { pg: true }` (off by
  default) adds `@opentelemetry/instrumentation-pg`: one span per query under the request that made it, named
  `SELECT <table>`, with `db.query.text` stripped of every literal and comment and never the bound values; no span
  outside a traced request and no connect spans. With metrics, the request's root server span also records
  `http.server.request.db.duration` and `http.server.request.db.queries` by method and route (`/node` exports
  their names as `REQUEST_DB_DURATION_METRIC_NAME` and `REQUEST_DB_QUERIES_METRIC_NAME`). README "Database queries".
  - Migrate: nothing. To see a screen's queries, set `instrumentations: { pg: true }` where the app starts
    observability (Next.js: `registerObservability`).

## 0.8.11

- Dependencies (#1692): OpenTelemetry SDK ~3.1.2 and its experimental packages ~0.302.0,
  `instrumentation-runtime-node` ~0.39.1 and `instrumentation-undici` ~0.36.1.

## 0.8.10

- **A rule may name its own contact point.** A rule's `notification_settings.receiver` in the rules file names the
  contact point that rule notifies; the file's `receiver` stays required and notifies every rule that names none.
  `grafana apply` checks that every contact point the file names exists and refuses, naming each missing one, before
  it writes anything; it keeps each rule's receiver in the `PUT` and prints a step for a rule that notifies another
  contact point than the file's. Notification policies stay untouched. A file whose rules name no receiver applies as
  before.
  - Migrate: nothing. An app that kept rule receivers beside the file (a `receivers.json` held by its tests) moves
    each one into its rule's `notification_settings.receiver`.

## 0.8.9

- **One place for an app's alert rules.** The rules file is `ops/grafana/rules.json` and its folder UID is the app's
  kebab-case name (`package.json` name without its scope); the README states both. `grafana apply` reads that file
  when `--rules` is not given. New `grafana check [--rules <file>] [--app <name>]` checks the file without Grafana:
  it exists, is valid, and its folder UID is the app's name; exit `1` otherwise, for an app's CI. `/node` exports
  `GRAFANA_RULES_PATH` and `toGrafanaFolderUid`.
  - Migrate: move the rules file to `ops/grafana/rules.json` (JSON; a YAML file or rules kept only in Grafana move
    into it) and add `npx softure-observability grafana check` to CI. `--rules` keeps working.

## 0.8.8

- **Host metrics** (`instrumentations.host`, on by default): the machine's memory (`system.memory.*` from
  `/proc/meminfo`), CPU (`system.cpu.utilization` between collections, `system.cpu.load_average.1m`,
  `system.cpu.logical.count`) and filesystems (`system.filesystem.limit|available|utilization` by
  `system.filesystem.mountpoint`, default `/`, set with `{ filesystems }`), read inside the process, so a container on
  a shared server shows a filling disk without a host agent.
- **Request metric for Next.js** (`instrumentations.serverSpanMetrics`, on by default where `http` is off, as in the
  Next.js adapter): `http.server.request.duration` from the root server spans, by method, status code and route,
  also without trace export. Before it, a Next.js app had no request metric and no alert could see a run of 5xx.
  - Migrate: nothing. About 10 new host series per process, and the request histogram per route and status in a
    Next.js app; `instrumentations: { host: false }` or `{ serverSpanMetrics: false }` turns either off.

## 0.8.7

- **Cloudflare Workers:** `withScheduledObservability(handler, options)` wraps the Worker's `scheduled` handler (a Cron
  Trigger) as `withObservability` wraps `fetch`: one internal span `scheduled` per firing (`faas.trigger`, `faas.cron`,
  `error.type` on a throw, thrown on) and the log records written while the handler's promise runs, sent over OTLP/HTTP
  JSON under `ctx.waitUntil`. Before it, the logs of background work on Workers waited for the next request's export
  or were lost, so a "jobs are silent" rule on the logs could not tell a dead Cron Trigger from a quiet one.
  - Migrate: nothing; a Worker with scheduled jobs wraps its `scheduled` export, usually under its own `serviceName`.

## 0.8.6

- `registerObservability` starts nothing on Cloudflare Workers and keeps the Node SDK behind a literal
  `process.env.NEXT_RUNTIME` branch, so a bundle that defines it as `"edge"` (OpenNext's middleware bundle) never pulls
  the SDK in; the Worker entry exports telemetry with `withObservability` (runtime-providers RP-10).
- **Cloudflare Workers:** a new entry `@softure-ai/observability/workers` with `withObservability(handler, options)`:
  a server span per request and the request's log records, sent over OTLP/HTTP JSON with `fetch` under
  `ctx.waitUntil`, with the same settings and service naming as on Node and nothing sent without an endpoint. The
  entries `.` and `./workers` are declared Workers-safe. Its `ignorePaths` follows the Node rules (whole segments,
  trailing slashes dropped, an entry without a leading `/` refused), from one matcher shared with the Node sampler.
- `buildServiceSilentRule` takes `signal: "logs"`: the rule fires when Loki has no record of the service for the
  window, for a service without metrics (a Worker). The default stays `metrics`; the logs rule has its own uid
  (`silent-logs-…`).
  - Migrate: nothing.

## 0.8.5

- `applyGrafanaResources` (and `softure-observability grafana apply`) gives each Grafana call 30 s (#1286), new
  option `timeoutMs`; a Grafana that never answers fails the apply as unreachable instead of hanging the deploy step.
  - Migrate: nothing.

## 0.8.4

- `grafana apply` keeps a rule's own notification grouping. A rule in the rules file may set `notification_settings`
  with `group_by`, `group_wait`, `group_interval` and `repeat_interval`; the apply merges it under the file's
  `receiver` instead of replacing it with `{ receiver }`, and the dry run and commit print a line for every rule that
  sets it. A `receiver` or an unknown key there makes the file invalid (one contact point per file stays the rule).
  Rules without it are applied exactly as before. `/node` exports the `RuleNotificationSettings` type.

## 0.8.3

- Memory gauges, on by default with metric export (`instrumentations.memory: false` turns them off):
  `process.memory.usage` (the resident set size) and, in a cgroup v2 container, `container.memory.usage`,
  `container.memory.working_set`, `container.memory.limit` and `container.memory.swap.usage`, read from
  `/sys/fs/cgroup` at each collection. The V8 heap alone did not show how close a memory-limited worker (ffmpeg,
  Chromium children, page cache) came to its container's limit. `/node` exports `MEMORY_METRIC_NAMES`.

## 0.8.2

- A logged `error` that is not an `Error` no longer comes out as its bare `typeof` (`exception.message="string"`).
  In `full` mode it is logged by its text: a string as itself, other primitives as `String(value)`, an object as its
  JSON capped at 1000 characters (its type and safe code when it cannot be serialized); `exception.type` is its type,
  or an object's class name. In `label` mode its text stays out and the message says so:
  `non-Error string (text withheld in label mode)`. The README names the attribute route (`reason_code`, `status`)
  for a reason that label mode keeps. `Error` values are logged as before.

## 0.8.1

- OpenTelemetry JS 3.1: the SDK packages on ~3.1.0, the exporters and `instrumentation-http` on ~0.301.0,
  `instrumentation-runtime-node` ~0.38.0, `instrumentation-undici` ~0.35.0.
- `forwarded-parse` is no longer a dependency of its own: `instrumentation-http` 0.301 imports it statically (0.300
  hid it behind a bundler helper), so Next.js output file tracing keeps it in a standalone build without the extra
  `require` in `startObservability`, and the version is the one `instrumentation-http` pins (2.2.0).

## 0.8.0

- OpenTelemetry JS 3.0: `@opentelemetry/api` ^1.10.0, the SDK packages on ~3.0.0 (`sdk-trace` replaces
  `sdk-trace-node`, plus `context-async-hooks`), the exporters and instrumentations on ~0.300.0;
  `@opentelemetry/api-logs` is no longer a dependency (the logs API is part of `@opentelemetry/api` 1.10).
  `startObservability` registers the same context manager (AsyncLocalStorage), W3C trace context and baggage
  propagation and global providers as before.
- New dependency `forwarded-parse` (2.1.2, the version `instrumentation-http` pins): instrumentation-http 0.300 loads
  it through a bundler helper that Next.js output file tracing cannot follow, so a `output: "standalone"` build left
  it out and the app failed at start ("Cannot find module 'forwarded-parse'"). `startObservability` now requires it
  where the tracer sees it.
- Migration: the app's own `@opentelemetry/api` must be 1.10 or newer. Next.js bundles the instrumentation hook
  against the copy at the app's root, so a lockfile that still hoists 1.9 fails the build with "Export logs doesn't
  exist in target module"; refresh the lockfile (or add `@opentelemetry/api@^1.10.0` to the app). An app that imports
  `@opentelemetry/api-logs` or `@opentelemetry/sdk-trace-node` next to this package moves to `@opentelemetry/api` and
  `@opentelemetry/sdk-trace` 3.

## 0.7.0

- `createOnRequestError` logs a client's aborted request (React's `The destination stream closed early.`,
  `ERR_STREAM_PREMATURE_CLOSE`, Next.js's `ResponseAborted`, Node's `aborted` with `ECONNRESET`) as `info` "request
  aborted by the client" with `outcome: "client_aborted"` and no exception, instead of `error` "request failed"
  (#1071). Every other error is logged as before. A second argument `{ isClientAbort }` replaces the check; the
  default is exported as `isClientAbortError`.
- Migration: an app that wraps the logger to downgrade these aborts can drop the wrapper. An alert or query on
  `request failed` no longer sees them; query `outcome="client_aborted"` to count them.

## 0.6.0

- `softure-observability grafana apply --rules <file> [--dashboard <file>] [--commit] [--paused]` and
  `applyGrafanaResources()` in `/node` apply Grafana alert rules and a dashboard kept as code in the app (#1006),
  with `GRAFANA_URL` and `GRAFANA_TOKEN` from the environment. Dry run by default; `--commit` creates the folder when
  missing, refuses when the contact point does not exist (it is never created), replaces the rule group in one `PUT`
  with `X-Disable-Provenance` and `notification_settings.receiver` on every rule, and upserts the dashboard.
  `--paused` applies every rule paused.
- `grafanaRulesFileSchema` / `parseGrafanaRulesFile` (and `grafanaDashboardSchema` / `parseGrafanaDashboard`) for the
  app's tests; builders `buildServiceSilentRule` and `buildLogProblemsRule` for the common rules, keyed on
  `service_namespace`, `service_name` and `deployment_environment`.
- New dependency: `zod`.
- Migration: an app with its own apply script moves its rules into the file shape of the README (folder, receiver,
  group, intervalSeconds, rules), drops `folderUID`, `ruleGroup` and `notification_settings` from each rule (the
  command sets them), runs the dry run, compares, then replaces its script with `grafana apply --commit`. Rules can
  keep their uids; a rule replaced by a builder gets the builder's uid, so Grafana deletes the old rule and creates
  the new one (its alert state starts over).

## 0.5.0

- `errorDetails: "label"` now tells errors apart without logging any message (#932). The label names the cause chain
  with safe codes, which may be Node system and undici codes as well as SQLSTATEs (`Error cause=Error
  code=ETIMEDOUT`), and `exception.stacktrace` holds the first two frames of the app without the message line (it
  was left out before). An `Error("Failed query: … params: …")` logs where it was thrown and nothing of its text.
- `createOnRequestError` adds `next.digest` when Next's digest is a hash (`<hash>` or `<hash>@E<n>`), the one the
  error page shows, and `next.render_source`. A `NEXT_*` digest is never logged.
- The README says why a record of Next.js's RSC payload path carries no trace id: Next.js 16 reports the error
  outside the request's context and passes no span.
- `@softure-ai/core` is no longer a dependency.
- Migration: none needed. A log query on the old label of an error whose direct cause has a SQLSTATE
  (`Error code=23505`) now matches `Error cause=DatabaseError code=23505`; query `code=23505` to match both. A
  console in label mode now prints the frames on the lines after the error line.

## 0.4.1

- `lifetime: "short"` for a process that does one job and ends (a migration, an ops script, a cron run) (#814): no
  metrics, since every run would only add new series under a new `service.instance.id`; traces and logs stay and are
  flushed when the process ends on its own (`beforeExit`), without calling `shutdown()`. `process.exit()` still needs
  an `await shutdown()` before it. New exported type: `ProcessLifetime`. The README's "Series" paragraph counts the
  cost per run.
- Migration: an app that sets `metrics: { enabled: false }` in its own script wrapper can pass `lifetime: "short"`
  instead; its explicit `shutdown()` before the end can stay (it is idempotent).
- Metrics: `http.client.request.duration` no longer counts the OTLP exporter's own requests (#810). The `node:http`
  instrumentation skips requests to the resolved trace, log and metric URLs (same scheme, host, port and path), so a
  process that makes no outgoing `node:http` calls of its own exports no client histogram at all (in an adopting
  app's job worker, 34 active series that measured only the export). Calls to other paths on the collector's host are still measured.
  An app that set `instrumentations: { http: false }` only to drop those series can remove it.

## 0.4.0

- Metrics: with an endpoint, `startObservability` also exports metrics over OTLP/HTTP protobuf to
  `<endpoint>/v1/metrics` (`OTEL_EXPORTER_OTLP_METRICS_ENDPOINT`, `_HEADERS`), every 60 s and on shutdown:
  `http.server.request.duration`, `http.client.request.duration` and Node.js runtime metrics (event loop, GC, heap)
  (#632). On by default. `metrics: { enabled: false }` or `OTEL_METRICS_EXPORTER=none` turns metric export off,
  `instrumentations: { runtime: false }` the runtime metrics only, `metrics.exportIntervalMs` sets the interval. The
  README's "Metrics" section counts the series it adds.
- Incoming requests to `node:http`/`node:https` servers (Express and the like) get server spans, so request latency
  and 4xx/5xx show in traces and the logs of a request carry its trace id (#632). Also when `node:http` was imported
  before `startObservability`. `traces.ignorePaths` drops them from traces and from the duration metric; the query
  string is recorded as `url.query=REDACTED`. Outgoing `http.request` calls get client spans. Off with
  `instrumentations: { http: false }`; off by default in `registerObservability` (`/next`), since Next.js spans its
  requests itself.
- `environment` is written as both `deployment.environment.name` and `deployment.environment`, as
  `SOFTURE.Common.Observability` (.NET) does, so dashboards filtering on `deployment_environment` match Node.js
  services too (#632).
- `ResolvedObservabilityConfig` carries `metrics: SignalExport | null` on the `export` variant; a test comparing the
  whole object with `toEqual` adds it. New exported types: `InstrumentationOptions`, `MetricOptions`.
- Migration: an app that set `OTEL_RESOURCE_ATTRIBUTES=deployment.environment=<env>` only to work around the missing
  key can drop it. An app that must not add series sets `metrics: { enabled: false }` before upgrading.
- Bundling: `startObservability` now imports `createRequire` from `node:module` at the top level. An ESM bundle whose
  esbuild banner also imports `createRequire` (the banner `softure-deploy init` wrote up to deploy 0.4.6) fails to
  load with `SyntaxError: Identifier 'createRequire' has already been declared`. Import it under another name in the
  banner: `import { createRequire as __bundleCreateRequire } from 'module'; const require =
  __bundleCreateRequire(import.meta.url);` (#681).

## 0.3.0

- An OTLP endpoint with a scheme other than `http:`/`https:` no longer throws at start: that signal is not exported
  and one warning names the option or variable and the scheme (#608). Docker BuildKit sets
  `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=unix:///dev/otel-grpc.sock` in every `RUN` step, so a script that started
  observability during `docker build` died with `must be an http(s) URL`; it now runs with export disabled. A value
  that is not a URL at all (`localhost:4318`) still throws.
- `ResolvedObservabilityConfig` (from `resolveObservabilityConfig`) carries `warnings: string[]` on both variants. A
  test that compares the whole object with `toEqual` adds `warnings: []`.
- Migration: an app that set `OTEL_SDK_DISABLED=true` on a Dockerfile `RUN` step only to get past this error can
  remove it after upgrading.

## 0.2.0

- `traces.stableHttpAttributes`: the legacy HTTP attributes of a server span are copied onto their stable names when
  it ends (`http.status_code` to `http.response.status_code`, `http.method` to `http.request.method`, `http.target` to
  `url.path` without the query); the legacy keys stay. On by default in `registerObservability` (`/next`), so
  Next.js's request spans match queries on the current conventions; off by default in `startObservability` (#545).
- `traces.ignorePaths`: incoming requests to these paths (and below them) get no trace, e.g. a container health check
  (#546).
- `probeObservability` (`/node`) and the `softure-observability ping` command: send one probe span and one probe log
  record (`softure.probe=true`) and report per signal whether the backend accepted it, with the HTTP status when not;
  the command exits non-zero then (#547).

## 0.1.3

- The `@softure-ai/core` range also accepts 0.2.0, so an app can install core 0.2.0 next to this version.

## 0.1.2

- `registerObservability` (`/next`) now starts under a standalone Next.js server (`node server.js`), where
  `NEXT_RUNTIME` is unset at runtime; before, it returned `null` there and exported nothing (#381). It still does
  nothing in the edge runtime. An app that called `startObservability` from `/node` as a workaround can go back to
  `registerObservability`.

## 0.1.1

- No change for an app: the code is that of 0.1.0. This is the first version published through the package's npm
  trusted publisher (OIDC, `release.yml`) with no token; 0.1.0 needed `NPM_TOKEN` as a new package.

## 0.1.0

- First version (#370).
- `createLogger` and `configureLogging`: levels, attributes, child loggers, console output and OpenTelemetry log
  records with the active trace and span ids; `errorDetails: "label"` keeps error messages and stacks out of logs.
- `startObservability` (`/node`): traces and logs over OTLP/HTTP protobuf to the endpoint from the options or
  `OTEL_EXPORTER_OTLP_*`, resource attributes from the options and `OTEL_*`, spans for outgoing `fetch`; nothing is
  exported without an endpoint, and export headers are never printed.
- `registerObservability` and `createOnRequestError` (`/next`) for a Next.js `instrumentation.ts`.
