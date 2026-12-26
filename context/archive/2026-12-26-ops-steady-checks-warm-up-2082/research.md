# Research: ops-steady-checks-warm-up-2082

## Findings
- `createHealthResponse(config)` (`src/server/health-response.ts`) opens the database, calls `collectHealthChecks`
  (database, each module's `health`, then `ops({ checks })`) and `runHealthChecks` with all of them on every call.
  Concurrent calls on Node share one run (`inFlight`); on Workers each request runs its own.
- `NamedHealthCheck` is `{ name, check }`; check names are unique (a repeat throws at the request).
- Process-wide state already lives on `globalThis` under a `Symbol.for` key (`health-database.ts`), because `next dev`
  re-evaluates modules and separate server bundles (instrumentation vs route) are separate module instances. The
  warm-up flag must be shared the same way: the app starts the warm-up from `instrumentation.ts` and the route reads it.
- A module check cannot say which half of it is steady: files checks its table and its storage in one function. The
  issue's per-module flag would need a change in `@softure-ai/core`'s `defineModule`; an option naming whole checks
  needs none, and files simply stays off the list (the app went from 20 to 2 statements that way: `select 1` + files).
- `./server` is declared Workers-safe (`package.json` `softure.workers`). `fetch`, `AbortSignal.timeout` and
  `performance.now` are available on Node 22 and workerd; no `node:net` is needed if readiness is "any HTTP answer".
- Loggers in jobs and files are `{ info, warn, error }` subsets of `@softure-ai/observability`'s `Logger`, with a
  console fallback that writes `key=value` fields.
- `HealthStatus` (`"ok" | "unavailable"`) is read by `alertFromHealthReport` in `@softure-ai/alerts`; adding a member
  would change a type other packages switch over.
- Next standalone awaits `register()` of `instrumentation.ts` before it serves; a warm-up awaited there would wait for
  a server that does not listen yet, so the app starts it without awaiting.
- deploy README "Health checks" paragraph (tools/deploy) documents `start_interval` within `start_period` 30 s.

## Options
- A (chosen): `ops({ steady: string[] })`, names validated like check names; `database` refused; an unknown name
  throws at the request like a repeated name. Warm-up in `./server`, readiness = any answer of the health path.
- B: per-module `health.everyProbe` in core. Rejected: needs a core release and splitting module checks.
- C: a new `createHealthRoute(options)`. Rejected: the option belongs with the other health options in `ops()`.
