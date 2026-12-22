# @softure-ai/observability

Logs, traces and metrics for Node.js processes and Next.js apps, shipped to any OpenTelemetry (OTLP/HTTP) backend:

- a structured logger: levels, attributes, child loggers, one line on the console, and an OpenTelemetry log record
  that carries the active trace and span ids ([Logger](#logger));
- one call that starts OpenTelemetry in a process: tracer, logger and meter providers exporting over OTLP/HTTP
  protobuf, the resource attributes the app chooses, server spans and a request duration metric for incoming HTTP
  requests, spans for outgoing `fetch`, and Node.js runtime metrics ([Node.js](#nodejs), [Metrics](#metrics),
  [Next.js](#nextjs));
- an `onRequestError` for Next.js that logs every failed request with its route ([Next.js](#nextjs));
- a probe that proves the backend accepts a span and a log record, as a function and as the
  `softure-observability ping` command ([Verifying the export](#verifying-the-export));
- Grafana alert rules and a dashboard kept as code in the app (`ops/grafana/rules.json`, in a Grafana folder named
  after the app), applied by `softure-observability grafana apply` and checked in CI by `grafana check`, with
  builders for the common rules ([Grafana alert rules and dashboards](#grafana-alert-rules-and-dashboards)).

The package carries no project, service or vendor names: the app passes them. With no endpoint configured nothing is
exported and the loggers write to the console only.

## Installation

```bash
npm install @softure-ai/observability
```

Inside this repository it is a workspace package.

## Configuration

`startObservability(options)` (and `registerObservability(options)` for Next.js) takes:

| Option | Environment fallback | Meaning |
| --- | --- | --- |
| `serviceName` | `OTEL_SERVICE_NAME`, then `service.name` in `OTEL_RESOURCE_ATTRIBUTES` | `service.name`: the process, e.g. `api` |
| `serviceNamespace` | `service.namespace` in `OTEL_RESOURCE_ATTRIBUTES` | `service.namespace`: the project |
| `serviceVersion` | `service.version` in `OTEL_RESOURCE_ATTRIBUTES` | `service.version` |
| `environment` | `deployment.environment.name` and `deployment.environment` in `OTEL_RESOURCE_ATTRIBUTES` | both `deployment.environment.name` and `deployment.environment`, e.g. `production` |
| `endpoint` | `OTEL_EXPORTER_OTLP_ENDPOINT` | base URL; `/v1/traces`, `/v1/logs` and `/v1/metrics` are appended |
| — | `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`, `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` | per-signal URL, used as given |
| `headers` | `OTEL_EXPORTER_OTLP_HEADERS` (`key=value,key2=value2`, URL-encoded values) | headers of every export, e.g. `Authorization` |
| — | `OTEL_EXPORTER_OTLP_TRACES_HEADERS`, `OTEL_EXPORTER_OTLP_LOGS_HEADERS`, `OTEL_EXPORTER_OTLP_METRICS_HEADERS` | added to the headers of one signal |
| `enabled` | `OTEL_SDK_DISABLED=true` turns export off | `false` turns export off |
| `instrumentations.fetch` | — | spans for outgoing `fetch` (undici); default `true`, `false` in the Next.js adapter |
| `instrumentations.http` | — | server spans and `http.server.request.duration` for incoming requests, spans for outgoing `http.request`; default `true`, `false` in the Next.js adapter, see [Incoming requests](#incoming-requests) |
| `instrumentations.runtime` | — | Node.js runtime metrics (event loop, GC, heap); default `true`, see [Metrics](#metrics) |
| `metrics.enabled` | `OTEL_METRICS_EXPORTER=none` turns metric export off | `false` exports no metrics; traces and logs stay; default `true` |
| `metrics.exportIntervalMs` | — | how often metrics are exported; default `60000` |
| `traces.ignorePaths` | — | paths whose incoming requests get no trace, e.g. `["/api/health"]`, see [Health checks](#health-checks) |
| `traces.stableHttpAttributes` | — | copies legacy HTTP server attributes onto their stable names; default `false`, `true` in the Next.js adapter, see [Next.js](#nextjs) |
| `logLevel` | `SOFTURE_LOG_LEVEL` | minimum level: `debug`, `info` (default), `warn`, `error` |
| `errorDetails` | — | `full` (default) or `label`, see [Errors and personal data](#errors-and-personal-data) |
| `handleSignals` | — | flush on SIGTERM and SIGINT (at most 5 s), then end the process; default `false` |

Options win over the environment. Headers merge per key: per-signal variables over `OTEL_EXPORTER_OTLP_HEADERS`,
`headers` over both. A signal without an endpoint is not exported; with neither, nothing is.

A malformed value (an endpoint that is not a URL, such as `localhost:4318` without `http://`, a header entry without a
key) throws at start with the name of the option or variable, never its value; in Next.js that stops the server from
starting, which is deliberate. An endpoint with a scheme other than `http:` or `https:` (Docker BuildKit sets
`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=unix:///dev/otel-grpc.sock` in every `RUN` step; `grpc://`) does not throw: that
signal is not exported, the start-up prints one warning naming the variable and the scheme, and the other signal keeps
its own endpoint. A per-signal variable is not replaced by `OTEL_EXPORTER_OTLP_ENDPOINT` then. A failed export (a wrong
token, an unreachable endpoint) is printed as an OpenTelemetry error on the console.

**Secrets.** The `Authorization` header is a credential: pass it from the environment (`OTEL_EXPORTER_OTLP_HEADERS`
or your own variable read into `headers`), never from code or a committed file. The package never prints headers;
its one start-up line names only the endpoint origin and `service.name`.

Example environment for a hosted OTLP gateway:

```bash
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp.example.com/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64 of instance-id:token>
```

## Node.js

Start it once, before the work begins:

```ts
import { createLogger } from "@softure-ai/observability";
import { startObservability } from "@softure-ai/observability/node";

const observability = startObservability({
  serviceName: "worker",
  serviceNamespace: "my-project",
  environment: process.env.APP_ENVIRONMENT,
  handleSignals: true,
});

const logger = createLogger("worker");
logger.info("started");

// A script that ends on its own: flush before it exits.
await observability.shutdown();
```

A second `startObservability` in the same process returns the first handle (and warns once).

`environment` is written under both `deployment.environment.name` and `deployment.environment`, the keys
`SOFTURE.Common.Observability` (.NET) writes, so a dashboard filtering on either label (`deployment_environment` or
`deployment_environment_name` in Prometheus) matches Node.js and .NET services alike.

`handleSignals: true` flushes on SIGTERM and SIGINT for at most 5 seconds. When the app has no listener of its own for
that signal, the package then re-raises it and the process ends as it would have; when the app listens to it itself,
ending the process stays the app's job (call `shutdown()` in that listener to wait for the flush).

### Scripts and one-shot processes

A migration, an ops script or a cron run does one job and ends. Start it with `lifetime: "short"`:

```ts
startObservability({ serviceName: "migrate", serviceNamespace: "my-project", lifetime: "short" });

await migrate();
// No shutdown() needed: the logs and traces are flushed when the process ends on its own.
```

- No metrics: every run gets a new `service.instance.id` and would add about 110 series that only last that run
  (see "Series" below). `metrics.enabled` and the metric instrumentations are ignored.
- Traces and logs are exported as for a long-running process.
- When the event loop empties (`beforeExit`), everything buffered is flushed before the process exits, and the exit code
  the script set (`process.exitCode`) stays. An unreachable endpoint delays the exit by the exporter timeout (10 s).
- `process.exit()` and an uncaught exception end the process without that flush: call `await observability.shutdown()`
  before `process.exit()`, and catch the script's error to log it and set `process.exitCode` instead of letting it
  escape.

### Incoming requests

Every request to a `node:http` or `node:https` server (Express, Fastify, a plain `http.createServer`) gets a server
span named by its method, with `http.request.method`, `url.path`, `http.response.status_code` and the client
address, and is counted in the `http.server.request.duration` metric. The logs written while the request is handled
carry its trace id. Outgoing `http.request` calls get client spans too (outgoing `fetch` is
`instrumentations.fetch`).

- The query string is never recorded: a request that has one gets `url.query=REDACTED`, because a query can carry a
  reset or unsubscribe token.
- Client spans keep no query string either: an outgoing `fetch` or `http.request` with one is exported with `url.full`
  (and the legacy `http.url`) cut before the `?` and `url.query=REDACTED`, because a query can carry an API key.
  Next.js names its fetch spans after the full URL (`fetch GET https://...`); the name and `next.span_name` lose the
  query too.
- It works whether the app imported `node:http` (or Express) before `startObservability` or not; start it first
  anyway, so the work before it is traced too.
- Span names carry no route (`GET`, not `GET /orders/:id`): the package does not instrument Express itself. Filter on
  `url.path` instead.
- `instrumentations: { http: false }` turns it off.

### Database queries

`instrumentations: { pg: true }` (off by default) traces the `pg` driver (`node-postgres`, also under drizzle or
`@softure-ai/db`):

- One client span per query made inside an active span (a traced request), as its child. A query outside any span (a
  worker's loop, a migration) gets none, and connecting gets no span of its own.
- The span is named by the statement's operation and first table, `db.query.summary` (`SELECT reels`), with
  `db.collection.name` (`reels`).
- `db.query.text` is the statement with every literal replaced by `?` (strings, escape strings, dollar-quoted text,
  numbers) and every comment removed; quoted identifiers and `$1` placeholders stay, and the text is cut at 2,000
  characters. Bound values are never recorded. So a query that inlines a token or an email in raw SQL shows `?`.
- A failed query's span has status `ERROR` with the message `PostgreSQL error (code: <SQLSTATE>)`
  (`PostgreSQL error (code: 22P02)`), never the server's message, which can quote a value the query was given.
- `db.response.returned_rows` holds how many rows the query returned (`rows.length`, summed over a multi-statement
  query; `rowCount` only for a result without rows), never the rows. An `UPDATE` or `DELETE` without `RETURNING`
  returns none, whatever it changed.
- With metrics, every request whose root server span this process made also records how long it read data: see
  `http.server.request.db.duration` and `http.server.request.db.queries` under "Metrics". The instrumentation adds
  its own `db.client.operation.duration` and the pool's connection gauges.
- The app needs `pg` installed; without it the option warns once and stays off. Start observability before the app
  opens its pool; a `pg` the app imported earlier is patched too. In Next.js keep `pg` in `serverExternalPackages`
  (it is in Next.js's default list), so the server requires it from `node_modules`.

### Stages of a request

Between the framework's request span and its query spans, `traceStage` (root entry, safe in pages, server actions and
Workers) shows the stages a request went through, the session check, each domain read, the view building:

```ts
import { traceStage, traceStageSync } from "@softure-ai/observability";

const session = await traceStage("session.check", () => requireSession());
const trips = await traceStage("trips.list", () => listTrips(session.userId));
const view = traceStageSync("trips.view", () => buildTripsView(trips));
```

- The span is named by the stage, comes from the tracer `@softure-ai/observability/stage` (`STAGE_TRACER_NAME`) and is
  the active span while the stage runs, so the query spans it makes are its children.
- `stage.outcome`: `ok`; `refused` when the stage returned `{ ok: false }` (an expected failure, not an error);
  `error` when it threw; `control_flow` when it threw Next.js's `redirect()`, `notFound()`, `forbidden()`,
  `unauthorized()` or a dynamic-rendering signal, which is rethrown unchanged and is not a failure.
- `stage.items`: the length of a returned list, bare or as the `value` of an `{ ok: true }` result.
- A thrown error sets `error.type` to its class (`_OTHER` for a thrown non-error) and an error status, and is
  rethrown; its message and stack are never recorded, since they can hold personal data.
- Without a tracer provider (observability not started, tests) the stage runs unchanged.

### Health checks

A container health check every 15 s is about 5,760 traces a day per container, most of what a quiet app sends.
`traces: { ignorePaths: ["/api/health"] }` drops the server span of such a request and every span under it, and
leaves it out of `http.server.request.duration`:

- an entry matches its own path and everything below it as whole segments: `/api/health` also drops
  `/api/health/live`, but not `/api/healthz`; the query string is ignored;
- only incoming requests (server spans) are matched, read from `url.path` or `http.target`; an outgoing call to that
  path is still traced;
- every other span is sampled as without the option (`ParentBased(AlwaysOn)`);
- an entry that does not start with `/` throws at start, with or without an endpoint.

The health check's own failures still reach the logs: only its traces are dropped.

## Metrics

With an endpoint, metrics go to `<endpoint>/v1/metrics` every 60 s (`metrics.exportIntervalMs`), cumulative, with
the same resource as traces and logs, and once more on `shutdown()`:

- `http.server.request.duration` (histogram, seconds) by `http.request.method`, `http.response.status_code`,
  `url.scheme` and `network.protocol.version`: request rate, latency and error rate. Where the http instrumentation is off (the Next.js
  adapter), `instrumentations.serverSpanMetrics` records the same histogram from the server spans the framework makes,
  by `http.request.method`, `http.response.status_code` and `http.route` (Next.js's `next.route`), also when traces
  are not exported; a path in `traces.ignorePaths` is not measured. Never by path, so its series stay
  bounded. `http.client.request.duration` likewise for outgoing calls, by `server.address`. The exporter's own
  requests to the trace, log and metric endpoints are not measured (nor traced); other paths on that host are.
- With `instrumentations.pg`: `http.server.request.db.duration` (histogram, seconds), the summed duration of the
  PostgreSQL queries each request made, and `http.server.request.db.queries` (histogram), how many, both by
  `http.request.method` and `http.route` (Next.js's `next.route`) of the request's root server span. A request
  without a query records `0`, so their count is the request count. Queries run in parallel add up: the duration is
  the time spent reading, not the wall time. A query span that ends after its request (a stream finished later) is
  not added. Prometheus names them `http_server_request_db_duration_seconds` and `http_server_request_db_queries`;
  per route, p90 data-read time is `histogram_quantile(0.9, sum by (le, http_route)
  (rate(http_server_request_db_duration_seconds_bucket[5m])))`. About 25 series per route and method.
- Node.js runtime metrics (`instrumentations.runtime`): `nodejs.eventloop.utilization`, `nodejs.eventloop.delay.*`,
  `nodejs.eventloop.time`, `v8js.gc.duration`, `v8js.memory.heap.*` per heap space, `v8js.resource.active`.
- Memory (`instrumentations.memory`): `process.memory.usage`, the process's resident set size, and inside a cgroup v2
  container (Docker, Kubernetes) the container's own memory, read from `/sys/fs/cgroup` at each collection:
  `container.memory.usage` (`memory.current`, page cache included), `container.memory.working_set` (usage minus
  `inactive_file`, what the kernel cannot drop before the OOM killer), `container.memory.limit` (`memory.max`, only when
  a limit is set) and `container.memory.swap.usage` (`memory.swap.current`). All in bytes (`By`), so Prometheus names
  them `process_memory_usage_bytes`, `container_memory_working_set_bytes` and so on. An alert near the limit compares
  the working set with the limit, e.g. `container_memory_working_set_bytes / container_memory_limit_bytes > 0.85`.
  Outside such a container (macOS, cgroup v1) only the process gauge reports; five series per process at most.
- Host (`instrumentations.host`): the machine the process runs on, read inside the process at each collection, so a
  container on a shared server reports the server without an agent. `system.memory.limit` and
  `system.memory.available` (`MemTotal`, `MemAvailable` of `/proc/meminfo`, bytes) and `system.memory.utilization`;
  `system.cpu.utilization` (busy share of all CPUs since the previous collection, none on the first),
  `system.cpu.load_average.1m` and `system.cpu.logical.count`; and per measured path `system.filesystem.limit`,
  `system.filesystem.available` (what an unprivileged process can still write) and `system.filesystem.utilization`,
  with the path as `system.filesystem.mountpoint`. `true` (the default) measures `/`, in a container the disk its
  image and volumes live on; `{ filesystems: ["/", "/srv/data"] }` names the paths. A container without lxcfs sees the
  host's `/proc`, which is the point; with lxcfs it sees its own limits. macOS has no `/proc`: only the CPU count and
  the filesystems report. An alert on a full disk: `system_filesystem_utilization_ratio > 0.85`. About 10 series per
  process.

**Series.** Backends that bill or cap by active series (Grafana Cloud Free counts them) see roughly 100 series per
process from the runtime metrics, and for each histogram about 17 series (buckets, sum, count) per combination of its
attributes: for a service answering `GET` and `POST` with `200`, `401` and `500`, about 100 for the request duration.
Several replicas multiply it. A one-shot process (a migration, a script, a cron run) pays this on every run: it gets a
new `service.instance.id` each time and exports once at the end, so about 110 new series per run that nobody reads;
three daily scripts add about 1,300 series a week. Start those with `lifetime: "short"` (see "Scripts and one-shot
processes"). `instrumentations: { runtime: false }` drops the runtime metrics; `metrics: { enabled: false }` or
`OTEL_METRICS_EXPORTER=none` exports no metrics at all.

## Next.js

`instrumentation.ts`:

```ts
import { createLogger } from "@softure-ai/observability";
import { createOnRequestError, registerObservability } from "@softure-ai/observability/next";

export async function register(): Promise<void> {
  await registerObservability({
    serviceName: "web",
    serviceNamespace: "my-project",
    environment: process.env.APP_ENVIRONMENT,
  });
}

export const onRequestError = createOnRequestError(createLogger("next"));
```

`next.config.ts`: keep the package and OpenTelemetry out of the server bundle:

```ts
const nextConfig = {
  serverExternalPackages: ["@softure-ai/observability"],
};
```

What you get:

- Next.js's own spans (the request, rendering, route handlers, `fetch`) go to the tracer provider the package
  registers. Next.js looks up the app's `@opentelemetry/api` first, so the app must resolve one copy of it:
  `npm ls @opentelemetry/api` should show a single version.
- The `node:http` instrumentation is off in Next.js (`instrumentations.http: false`), because Next.js spans every
  request itself; a second server span would re-parent Next.js's own. Runtime metrics are exported as in Node.js.
- `fetch` spans of the undici instrumentation are off in Next.js, because Next.js spans `fetch` itself. Turning
  them on (`instrumentations: { fetch: true }`) calls for `NEXT_OTEL_FETCH_DISABLED=1`, or every call is spanned twice.
- `registerObservability` does nothing in the edge runtime, and starts in every Node.js server: `next start` and the
  standalone `server.js` (`output: "standalone"`, where `NEXT_RUNTIME` is unset at runtime) alike.
- Next.js's server spans (`BaseServer.handleRequest`) carry only the legacy HTTP attributes. The adapter copies them
  onto their stable names when the span ends (`traces.stableHttpAttributes`, on by default here), so queries written
  against the current conventions match:

  | Legacy (kept) | Stable (added) |
  | --- | --- |
  | `http.status_code` | `http.response.status_code` |
  | `http.method` | `http.request.method` |
  | `http.target` | `url.path` (without the query string) |

  A stable key the span already has is kept. Before an app runs a version with this, query `http.status_code`
  (e.g. `span.http.status_code >= 500` in Tempo). `traces: { stableHttpAttributes: false }` turns it off.
- The query string never reaches the trace store: a server span whose `http.target` has one (e.g. an RSC navigation,
  `/?place=...&_rsc=...`) ends with `http.target` cut to its path and `url.query=REDACTED`, as `node:http` spans do,
  because a query can carry names a user typed or reset and unsubscribe tokens. This holds with
  `stableHttpAttributes: false` too.
- `onRequestError` logs one error record per failed request with `http.request.method`, `url.path` (without the
  query string, which can carry tokens), `next.route`, `next.route_type`, `next.render_source` (when Next.js passes
  it) and the error. Request headers are never logged.
- A client's aborted request (a page change, a refresh or a lost connection before the response finished) is not a
  failure: React's `The destination stream closed early.`, Node's `ERR_STREAM_PREMATURE_CLOSE`, Next.js's
  `ResponseAborted` and Node's request `aborted` (`ECONNRESET`) are logged as one `info` record `request aborted by
  the client` with the same request fields, `outcome: "client_aborted"` and no exception, so an alert that counts
  `ERROR` records does not fire. Messages match exactly; every other error stays `error`. `createOnRequestError(logger,
  { isClientAbort })` replaces the check: compose with the exported `isClientAbortError` to recognise more, or pass
  `() => false` to log every abort as an error.
- `next.digest` is the digest the error page shows the user (`<hash>` or `<hash>@E<n>`), so a user's report matches
  the log line and repeats of one error group. A `NEXT_*` digest (a redirect, `notFound`) is never logged: it can
  carry a URL.
- Trace ids: the record carries `trace_id` and `span_id` only when Next.js calls `onRequestError` inside the request's
  span. On the RSC payload path (client navigation, `next.render_source=react-server-components-payload`) Next.js
  16 reports the error while the response stream is read, outside the request's context, and passes no span: that
  record has no trace id, and the trace has no error span either. Nothing in the app can recover them; find the
  trace by route and time, and the error by `next.digest`.

### Browser page timings

The browser measures its own loads and reports them to the app, which records them with its metric export: no OTLP
token, no third party, no personal data. A beacon from an analytics vendor can stop without notice; this keeps
measuring.

The route (`app/page-timings/route.ts`), with the app's session and rate limit:

```ts
import { createPageTimingsRoute } from "@softure-ai/observability/next";

import { SCREEN_ROUTES } from "@/screen-routes";

export const { POST } = createPageTimingsRoute({
  routes: SCREEN_ROUTES, // ["/reels", "/reels/[reelId]", ...]
  isAllowed: async () => (await getCurrentUser()) !== null,
  limit: async () => consumeMyRateLimit(), // { ok: true } or { ok: false, retryAfterSeconds }
});
```

A client component in the app's layout:

```tsx
"use client";
import { startPageTimings, type PageTimings } from "@softure-ai/observability/browser";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function PageTimingsReporter() {
  const pathname = usePathname();
  const timings = useRef<PageTimings | null>(null);
  useEffect(() => {
    timings.current = startPageTimings({
      url: "/page-timings",
      routes: SCREEN_ROUTES,
      isSettled: () => document.querySelector("[data-skeleton]") === null,
    });
    return () => timings.current?.stop();
  }, []);
  useEffect(() => timings.current?.shown(pathname), [pathname]);
  return null;
}
```

- **What is measured.** Each hard load once per document: `ttfb` (`responseStart`), `fcp` (the
  `first-contentful-paint` entry, when the browser has one) and `load` (`loadEventEnd`), all from the navigation's
  start (a first contentful paint that comes after `load`, behind a launch screen, is taken from a
  `PerformanceObserver` when it comes), labelled by the document's own path (a reporter mounted after a sign-in page routed into the app reports
  nothing for that load). Each screen change inside the app: `screen`, from the same-origin link click (left button, no modifier key,
  no other target, no download), the `popstate` of a back or forward step, or `markNavigation(pathname?)` for a
  `router.push`, to the first painted frame after `isSettled()` holds on the new path. Next.js changes the path
  when a `loading.tsx` skeleton shows, so `isSettled` is what tells a screen from its skeleton; without it the path
  change counts. A screen that does not settle within `settleTimeoutMs` (30 s) is not reported.
- **Labels.** `route` is the app's pattern for the path (`matchRoutePattern`: `[name]` one segment, `[...name]` one
  or more, fewer dynamic segments win); a path outside the list is not reported, and the route refuses a pattern
  outside its list, so no id reaches a label. `device` is `phone` when `phoneQuery` (`(max-width: 768px)`) matches,
  else `desk`. `timing` is `ttfb`, `fcp`, `load` or `screen`.
- **Sending.** Batches of up to `maxBatch` (20) entries by `navigator.sendBeacon` with the page's cookies, sent when
  full, every `flushIntervalMs` (60 s), when the page is hidden and on `pagehide`; a refused beacon falls back to
  `fetch` with `keepalive`, and a report that cannot be sent is dropped. A timing is capped at 300 s.
- **The route.** 401 when `isAllowed` refuses, 413 over 16 KB, 400 for a body that is not JSON or not the schema (at
  most 50 entries, known labels, 0 to 300 s), 429 with `retry-after` when `limit` refuses, else 204; always
  `private, no-store`. Keep the path out of a service worker's cache and inside the app's sign-in.
- **The metric.** `browser.page.timing` (`PAGE_TIMING_METRIC_NAME`), unit `s`, buckets 0.05 to 60 s; Prometheus reads
  `browser_page_timing_seconds_bucket{route, device, timing}`. p90 of a screen on phones:
  `histogram_quantile(0.9, sum by (le, route) (rate(browser_page_timing_seconds_bucket{timing="screen", device="phone"}[1h])))`.
  Series: routes × 2 devices × 4 timings. Without a meter provider the route answers 204 and records nothing.
- `@softure-ai/observability/browser` imports nothing (no OpenTelemetry, no zod): a few kilobytes in a client bundle.

## Cloudflare Workers

`@softure-ai/observability/workers` (no OpenTelemetry SDK: it does not run in workerd) wraps the Worker's fetch
handler. Each request gets one server span (`GET`, `http.request.method`, `url.path`, `url.scheme`, `server.address`,
`http.response.status_code`, `error.type` on a throw or a 5xx), and every `createLogger` record written during it
carries that span's trace and span ids. Both are sent over OTLP/HTTP JSON with `fetch` under `ctx.waitUntil`, so the
response does not wait. An incoming `traceparent` continues the caller's trace. A thrown error is logged as
`request failed` and thrown on.

```ts
import { createLogger } from "@softure-ai/observability";
import { withObservability } from "@softure-ai/observability/workers";

const log = createLogger("shop");

export default {
  fetch: withObservability(async (request, env, ctx) => handle(request, env, ctx), {
    serviceNamespace: "shop",
    serviceName: "shop",
    environment: "production",
    ignorePaths: ["/api/health"],
  }),
};
```

The `scheduled` export (a Cron Trigger) takes `withScheduledObservability(handler, options)` with the same options
except `ignorePaths`: one internal span `scheduled` per firing (`faas.trigger` `timer`, `faas.cron`, `error.type` when
it throws, thrown on) and the records written while the handler's promise runs. Give it its own `serviceName` (e.g.
`shop-jobs`) so a silence rule on the logs (below) watches the background work apart from the requests:

```ts
export default {
  fetch: withObservability(handleRequest, { serviceNamespace: "shop", serviceName: "shop" }),
  scheduled: withScheduledObservability(runJobsTick, { serviceNamespace: "shop", serviceName: "shop-jobs" }),
};
```

Settings are the Node entry's: the options first, then `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`,
`OTEL_SERVICE_NAME` and the other `OTEL_*` variables from the Worker's bindings (secrets: `wrangler secret put`).
Without an endpoint nothing is sent. No metrics: an isolate has no process to measure, so the "service is silent"
rule watches the logs instead (`buildServiceSilentRule({ signal: "logs", ... })`); a Worker whose scheduled jobs log
every run keeps it quiet. A record written outside a request (at module load) goes with the next request's export.

## Verifying the export

An app that logs only `warn` and `error` sends no log record until something fails, so a wrong `/v1/logs` endpoint
or a token without log-write scope would stay hidden until the logs are needed. The start-up line
`observability: exporting …` only says export is configured. The probe says whether the backend accepts it:

```bash
# Same OTEL_* variables as the app; once per release, e.g. as a deploy verification step.
npx softure-observability ping --service-name web
```

```text
traces: accepted by https://otlp.example.com/otlp/v1/traces
logs: refused by https://otlp.example.com/otlp/v1/logs (HTTP 401: Unauthorized)
```

- It sends one span and one log record, both named `softure.probe` with the attribute `softure.probe=true`, so a query
  can leave them out (`softure.probe != true`).
- Exit code `0` when every configured signal is accepted; `1` when one is refused (with the HTTP status, or
  `no response` for an unreachable endpoint or a timeout of 10 s), when no endpoint is set, or when a variable is
  malformed; `2` on a usage error. A signal without an endpoint prints `not configured` and does not fail the check.
- Headers are never printed, and the endpoint shows as origin and path only.

From code, `probeObservability(options)` of `/node` takes the options of `startObservability` (plus `timeoutMs`) and
returns the outcome per signal. It uses providers of its own, so calling it in a running app leaves the app's export
alone.

## Grafana alert rules and dashboards

An app that exports to Grafana keeps its alert rules (and a dashboard) as JSON in its repository and applies them
with the package, instead of an apply script of its own:

```bash
# GRAFANA_URL and GRAFANA_TOKEN (a service account token) from the environment.
npx softure-observability grafana apply --dashboard ops/grafana/dashboard.json
npx softure-observability grafana apply --dashboard ops/grafana/dashboard.json --commit
```

```text
folder "Shop alerts" (shop): will be created
rule group "shop": will be replaced (add silent-1f0c…; update logs-9a2e…; remove made-in-ui), 3 rules active, notifying "owner-mail"
dashboard "Shop overview" (shop-overview): will be updated
dry run: nothing was changed; pass --commit to apply
```

- Without `--commit` the command only reads Grafana and prints what a commit would do.
- `--commit` creates the folder when it is missing, replaces the rule group in one `PUT` (with
  `X-Disable-Provenance`, so the rules stay editable in the UI), and upserts the dashboard into the same folder.
  **The group is replaced as a whole**: a rule added to it in the UI is removed; the dry run names it first.
- Every contact point the file names (its `receiver` and a rule's own, below) must exist: it holds a personal
  address, so the command never creates it and refuses (exit `1`, naming each missing one) before writing anything.
  Notification policies are not touched: every rule carries `notification_settings: { receiver }` (its own, else the
  file's), plus the rule's own grouping and timings when it sets them (below).
- `--paused` applies every rule paused, e.g. before the first release that sends telemetry, so the silence rules do
  not mail at once. Applying again without it resumes them; a rule with `"isPaused": true` in the file stays paused.
- Exit code `0` when applied or planned; `1` when refused, when Grafana answers with an error (the call and its HTTP
  status are printed, the token never), when a variable is missing or a file is invalid; `2` on a usage error.

### Where the rules live

Two conventions let a reader (a dashboard of every app's health, a teammate) find any app's rules without asking:

- **The file is `ops/grafana/rules.json`** in the app's root, JSON in the shape below. `grafana apply` and
  `grafana check` read it when `--rules` is not given. Not `grafana/alert-rules.json`, not YAML, not only in Grafana.
  The folder title, rule titles and annotations may be in the language the owner reads the alert mails in:
  `@softure-ai/config`'s language gate skips them in this file (0.1.9 and later).
- **The folder UID is the app's kebab-case name**: the `name` in the app's `package.json` without its npm scope,
  lowercase, other characters than `a-z0-9` as `-` (`@acme/Shop App` is `shop-app`). In Grafana, an app's rules are
  in the folder with that UID, so a reader without the repository finds them there.

`grafana check` holds an app to both, without Grafana or any variable, so it fits the app's CI:

```bash
npx softure-observability grafana check              # app name from package.json
npx softure-observability grafana check --app shop   # an app whose package name is not its name (a monorepo's "web")
```

```text
ops/grafana/rules.json: folder "shop" (app "@acme/shop"), group "shop", 3 rules
```

It exits `1` when the file is not at `ops/grafana/rules.json` (or at `--rules`), when it is invalid, or when its
folder UID is not the app's kebab-case name; `2` on a usage error. From code, `/node` exports `GRAFANA_RULES_PATH`
and `toGrafanaFolderUid(appName)`.

### The rules file

```json
{
  "folder": { "uid": "shop", "title": "Shop alerts" },
  "receiver": "owner-mail",
  "group": "shop",
  "intervalSeconds": 60,
  "rules": [{ "uid": "…", "title": "…", "condition": "C", "data": [], "for": "0s", "noDataState": "OK" }]
}
```

Each rule is a Grafana provisioning rule: `uid`, `title`, `condition` and `data` are checked, every other field is
passed on as written. `intervalSeconds` defaults to 60 and is a multiple of 10. The dashboard file is a dashboard JSON
model with a `uid` and a `title`.

A rule that needs its own contact point, grouping or timings sets `notification_settings`; the apply adds the file's
`receiver` when the rule names none and prints a line for the rule (`rule "Error burst" (errors-burst): notifications
grouped by alertname, service_name`). It takes `receiver` (the name of an existing contact point), `group_by` (label
names; Grafana keeps `alertname` and `grafana_folder` in it itself, `["..."]` groups by every label), `group_wait`,
`group_interval` and `repeat_interval` (durations such as `30s`, `5m`, `4h`); any other key there makes the file
invalid. Without `group_by` a rule takes Grafana's default grouping (`alertname`, `grafana_folder`), so a per-service
rule (`sum by (service_name) (...)`) firing for two services at once sends one mail:

```json
{
  "uid": "errors-burst",
  "title": "Error burst",
  "condition": "C",
  "data": [],
  "notification_settings": { "group_by": ["alertname", "service_name"] }
}
```

Rules that notify different people or in different ways name their contact points; the file's `receiver` is the
default. For example, critical rules mail the owner (the file's `owner-mail`), a critical rule over a long window mails
through a contact point with "Disable resolved message" on, and a warning goes to a contact point with no integrations,
so it shows in Grafana and mails nobody. The apply prints `rule "Web warnings" (web-warn): notifications to
"grafana-only"` for it:

```json
{
  "uid": "web-warn",
  "title": "Web warnings",
  "condition": "C",
  "data": [],
  "labels": { "severity": "warning" },
  "notification_settings": { "receiver": "grafana-only" }
}
```

From code, `/node` exports `applyGrafanaResources({ url, token, rules, dashboard, commit, paused })` (it returns the
steps and `applied`, `planned`, `refused` or `failed`), `grafanaRulesFileSchema` and `parseGrafanaRulesFile` (and the
same for a dashboard), and builders for the common rules, keyed on the labels this package's export writes
(`service_namespace`, `service_name`, `deployment_environment`):

- `buildServiceSilentRule({ service, datasourceUid })`: no `target_info` sample from the service for
  `windowMinutes` (default 10). Build one for the app and one for its worker.
- `buildLogProblemsRule({ service, datasourceUid })`: the service logged `WARN` or `ERROR` (`severity_text` in Loki)
  in the last `windowMinutes` (default 5); `severities` changes the levels.

`service` is `{ namespace, name, environment }`, the values the app passes to `startObservability` /
`registerObservability`. The uid is derived from the service, so it stays the same between runs. A test can hold the
file to the names:

```ts
import { buildServiceSilentRule, parseGrafanaRulesFile } from "@softure-ai/observability/node";
import rulesJson from "../ops/grafana/rules.json";

const parsed = parseGrafanaRulesFile(rulesJson);
expect(parsed.isValid && parsed.value.rules).toContainEqual(
  buildServiceSilentRule({
    service: { namespace: "shop", name: "worker", environment: "production" },
    datasourceUid: "grafanacloud-prom",
  }),
);
```

## Logger

```ts
import { configureLogging, createLogger } from "@softure-ai/observability";

const logger = createLogger("orders");
logger.info("order saved", { orderId: 42 });

const tenantLogger = logger.child({ tenant: "acme" });
tenantLogger.warn("slow query", { ms: 1200 });

try {
  await save();
} catch (error) {
  logger.error("order save failed", { error, orderId: 42 });
}
```

- Console: `info orders: order saved orderId=42`; `warn` and `error` go to `console.error`, the rest to `console.log`.
  Line breaks in the message, in the `error=` text and in the header of a printed stack are escaped, so a call can
  never print a line that looks like another log line.
- OpenTelemetry: one log record per call, with the logger name as the instrumentation scope, the severity, the
  message as the body and the fields as attributes; inside an active span it carries the trace and span ids.
- Field values: strings, numbers, booleans and arrays of one of them stay as they are; a `Date` becomes its ISO
  string, anything else its JSON; `undefined` and `null` are left out. `error` is the thrown value.
- Level: the logger's own `level` option, else `configureLogging({ level })`, else `SOFTURE_LOG_LEVEL`, else `info`.
- The logger works without `startObservability` (tests, scripts): it writes to the console only.

### Errors and personal data

By default an error is recorded as `exception.type`, `exception.message` and `exception.stacktrace`. Error messages
can carry personal data (a database error holds the failed query and its parameters). An app that cannot allow that
anywhere sets `errorDetails: "label"` (or `configureLogging({ errorDetails: "label" })`). No message is logged, of the
error or of its causes; what is logged identifies the error without its text:

- `exception.message` is the label: the class name and a safe code of the error, then up to three causes
  (`error.cause` and theirs) the same way, e.g. `Error cause=Error code=ETIMEDOUT` or
  `Error cause=DatabaseError code=23505`. A safe code is a SQLSTATE, a Node system code (`ECONNREFUSED`), an undici
  code (`UND_ERR_CONNECT_TIMEOUT`) or an integer; any other code is left out, since it could be free text. A cause
  that is not an `Error` is its type (`cause=string`).
- `exception.stacktrace` holds the first two frames of the app (`at loadOrders (/app/.next/server/…:12:7)`), without
  the message line. Frames in `node_modules` and Node's internals are skipped, unless there are no others. When the
  error's message was changed after its stack was taken, no frames are logged.

Label mode reaches the traces too. Errors that other libraries record on their own spans (Next.js puts a failed
render's exception and message on its route span) are recorded as the type, the label and the app frames, and an
`ERROR` span status carries the label of the last error recorded on that span, or no message. A query span keeps its
`PostgreSQL error (code: <SQLSTATE>)` status. In `full` mode spans are exported as the libraries wrote them.

A logged `error` that is not an `Error` (a string reason, a result value, a plain object) keeps its type in
`exception.type` (`string`, `number`, `null`, `object`, or an object's class name). In `full` mode
`exception.message` is its text: a string as itself, an object as its JSON (or its type and safe code when it
cannot be serialized), capped at 1000 characters. In `label` mode its text is withheld and the record says so:
`non-Error string (text withheld in label mode)`, `non-Error object code=ECONNREFUSED (value withheld in label mode)`.
To log a reason that label mode keeps, pass it as plain attributes that carry no free text, e.g.
`logger.warn("voice isolation refused", { reason_code: "audio_too_short", status: 400 })`.

## Limitations

- No browser OTLP export: an OTLP token must not reach a client bundle. The browser's page timings go through the app
  ("Browser page timings"); for errors use the frontend's own error reporting.
- No framework instrumentation (Express, Fastify): server spans and metrics carry no route.
- The probe (`softure-observability ping`) checks traces and logs only, not metrics.
- OTLP/HTTP protobuf on Node (no gRPC); OTLP/HTTP JSON on Workers.
- On Workers: one span per request or scheduled run (no child spans for outgoing `fetch` or database calls) and no
  metrics. A scheduled handler's records are sent only for work its promise awaits.
- `grafana apply` speaks to Grafana only, and creates neither contact points nor notification policies.
- Batches are sent every few seconds; a process killed without `shutdown()` (or `handleSignals`) can lose the last one.
