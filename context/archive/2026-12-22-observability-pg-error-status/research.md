---
change_id: observability-pg-error-status
---

# Research: observability-pg-error-status

Sources: `foundation/observability/src/node/pg-queries.ts`, `node_modules/@opentelemetry/instrumentation-pg/dist/utils.mjs`
and `instrumentation.mjs` (0.80.0), `node_modules/@opentelemetry/sdk-trace/dist/Span.mjs`, `tests/pg.test.ts`,
`tests/fake-postgres.ts`.

- Every error path of instrumentation-pg (callback, promise, synchronous throw) calls
  `span.recordException(sanitizedErrorMessage(err))` and then `span.setStatus({ code: ERROR, message: err.message })`.
  The exception text holds only the error's name and code.
- `requestHook` runs with the query span before the query is sent, so the span's methods can be wrapped there.
- The SDK span keeps `status.message` as given; nothing else scrubs it before export.
- `fake-postgres.ts` answers every statement with rows; an `ErrorResponse` (`E` with `S`, `V`, `C`, `M` fields) is
  enough for `pg` to reject the query, for the simple and the extended protocol.
