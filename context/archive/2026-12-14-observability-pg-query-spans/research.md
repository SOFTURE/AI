# Research: observability-pg-query-spans

## Question
How do query spans reach the request that made them in an ESM Next.js app, and what does instrumentation-pg record?

## Findings
- Checked against a local PostgreSQL 16 with `pg` 8.23.1 and drizzle 0.45 (script outside the repository): with
  `PgInstrumentation` registered before `await import("pg")`, `pg.Pool` queries made inside an active span are its
  children, also on a new connection and for parallel queries, with `ignoreConnectSpans: true` (no `pg-pool.connect`
  / `pg.connect` spans, which doubled the span count). An ESM import of `pg` (CJS) goes through the CJS loader, so the
  require hook patches it; requiring `pg` once at start also patches a copy the app imported earlier (shared
  prototype), as the package already does for `node:http`.
- `requireParentSpan: true` drops queries with no active span (a worker loop, a migration).
- `db.query.text` is the statement as sent: drizzle's parameters stay `$1`, but `sql\`... 'secret'\`` showed the
  literal. `enhancedDatabaseReporting` (values) defaults to off. `requestHook(span, { query: { text } })` runs
  synchronously after the attributes are set, so it can overwrite `db.query.text` and rename the span.
- The span name is `pg.query:SELECT <database>`; semantic conventions name a query span by `db.query.summary`
  (`SELECT reels`).
- The instrumentation records `db.client.operation.duration` and pool gauges through the meter provider it is given.
- Next.js's root server span (`BaseServer.handleRequest`, kind SERVER, `next.route`) ends after the streamed body;
  `ServerSpanMetricsProcessor` already identifies it (no local parent).

## Recommendation
An `instrumentations.pg` option (default off) registering PgInstrumentation with `requireParentSpan`,
`ignoreConnectSpans` and a request hook that writes the scrubbed text, `db.query.summary`, `db.collection.name` and
the summary as the span name; a span processor summing query spans per local root server span into two histograms.
