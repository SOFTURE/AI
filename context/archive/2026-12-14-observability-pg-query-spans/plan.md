# Plan: observability-pg-query-spans

## Approach
- `src/node/pg-queries.ts`: `scrubQueryText(text)` (one tokenizer pass: quoted identifiers kept; string, escape and
  dollar-quoted literals, numbers and comments replaced by `?` or removed; capped at 2,000 characters),
  `summarizeQuery(text)` (`{ operation, collection?, summary }`), `createPgInstrumentation()` (config above).
- `src/node/request-db-time.ts`: `RequestDbTimeProcessor` (onStart of a local root SERVER span opens an entry by trace
  id; onEnd of a `db.system.name=postgresql` CLIENT span adds its duration and one query; onEnd of the root records
  `http.server.request.db.duration` (s) and `http.server.request.db.queries` by method and route, then forgets the
  entry; at most 1,000 open entries, the oldest dropped).
- `start.ts`: with `instrumentations.pg === true`, the instrumentation joins the list, `pg` is required once from the
  app's folder (a missing `pg` warns and skips), and the processor joins the span processors when metrics export.
- `config.ts` doc, README ("Database queries" under Node.js, the two metrics under Metrics), CHANGELOG, version via
  `npm run release:version -- observability minor` (patch if minor is refused).

## Phases
1. **Scrubbing and summary, test-first** (`tests/pg-queries.test.ts`): strings, `E''`, `''` escapes, dollar quotes,
   numbers, comments, quoted identifiers and `$1` kept, the cap; summaries for SELECT/INSERT/UPDATE/DELETE, schema
   names, no table (`SELECT 1`), empty text.
2. **Instrumentation and metrics, test-first** (`tests/pg.test.ts`, a fake PostgreSQL server on a local socket that
   answers the simple and extended protocol): a `pg.Pool` query inside a server span is its child named
   `SELECT reels` with no literal or value in any attribute; a query outside a span makes none; no connect spans;
   the two histograms by route after the root ends; off by default; the processor's cap and its other-span cases.
3. **Docs and version.**

## Done when
- New tests fail without the code and pass with it; typecheck, lint, the package suite and the pull request's CI are
  green; the release publishes the version.

## Progress
- [x] 1 Scrubbing and summary (daa1531): `tests/pg-queries.test.ts`, 19 tests (literals, escapes, dollar quotes, numbers, comments, identifiers, cut, summaries)
- [x] 2 Instrumentation and metrics (daa1531): `tests/pg.test.ts` (fake PostgreSQL server, 7 tests: child spans without literal or value, none outside a span, the two histograms, remote parent, late spans, the 1,000 cap) and `tests/start-pg.test.ts` (4 tests through `startObservability` and an OTLP receiver: exported spans and metrics, off by default, missing `pg` warns, no metric export); package suite 266 green, typecheck and lint green
- [x] 3 Docs and version (92e7d19, 05ad675, e1aa0d0): README "Database queries" and the two metrics, CHANGELOG, version 0.8.12

## Decisions (auto)
- The example app's lockfile kept the observability entry of 0.8.0 (npm does not refresh a packed `file:` dependency's
  metadata), so its `npm ci` missed the new dependency (CI: example e2e and container). The entry was removed and the
  lock regenerated with `npm install --package-lock-only`: it now matches 0.8.12 and moves the example's OpenTelemetry
  to the package's ~3.1.2 / ~0.302.0 line.
- Patch bump (0.8.12), not minor: a minor is refused (`backup` and `deploy` would have to widen `^0.8` and release);
  the option is additive and off by default.
- One kept PgInstrumentation instance, re-enabled on each start, like the http one: require-in-the-middle patches
  `pg` for the first instance only (seen in the tests, where a second instance made no spans). The instance is kept
  on globalThis, and when OpenTelemetry's one require hook already handed `pg` over before the option was on (a second
  start in the process), `loadPgModule` patches the loaded copy through the instrumentation's module definition.
- Scrub in the package instead of trusting parameterized queries: raw SQL with literals is common in ORMs.
- Sum of query durations, not wall time: parallel reads add up, which is what "how much reading" means; the count
  says how many.
