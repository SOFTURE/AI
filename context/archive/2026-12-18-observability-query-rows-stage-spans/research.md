# Research: observability-query-rows-stage-spans

## Row count
- `@opentelemetry/instrumentation-pg` 0.79 calls `config.responseHook(span, { data: pgResult })` from
  `handleExecutionResult` after a successful query, for callback and promise queries, inside
  `safeExecuteInTheMiddle` (a throwing hook is logged, not rethrown), before the span ends.
- `pgResult` is a `QueryResult` (`rows`, `rowCount`), or an array of them for a simple query with several
  statements. `rowCount` comes from the command tag: for `UPDATE` or `DELETE` without `RETURNING` it counts the rows
  changed, while `rows` is empty. `rowCount` is `null` for a command without a count (`BEGIN`, `SET`).
- OpenTelemetry semantic conventions (database spans): `db.response.returned_rows`, "number of rows returned by the
  operation". So `rows.length` matches the name; `rowCount` stands in only when `rows` is missing.
- The fake server in `tests/fake-postgres.ts` answers every query with no rows (`SELECT 0`, no row description), so
  a test of the count needs it to send rows.

## Stage spans
- The root entry (`.`) already imports `@opentelemetry/api` (logger), carries no SDK and is listed under
  `softure.workers`: a helper there is importable from Next.js pages, server actions and Workers.
- `trace.getTracer(name).startActiveSpan` makes the span the active one, so query spans made inside nest under it;
  without a registered provider the API's no-op tracer runs the callback unchanged.
- Next.js marks control-flow throws with a `digest`: `NEXT_REDIRECT;...` (`redirect`, `permanentRedirect`),
  `NEXT_HTTP_ERROR_FALLBACK;404` (`notFound`, `forbidden`, `unauthorized`), `NEXT_NOT_FOUND` (older versions),
  `DYNAMIC_SERVER_USAGE` (a dynamic API during a static render) and `BAILOUT_TO_CLIENT_SIDE_RENDERING`. They must be
  rethrown unchanged and are not failures.
- `span.recordException(error)` stores the message and stack, which can hold personal data; the helper sets only
  `error.type` (the error's class) and an error status without a message.
