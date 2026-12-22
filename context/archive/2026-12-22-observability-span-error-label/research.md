---
change_id: observability-span-error-label
---

# Research: observability-span-error-label

Sources: `node_modules/next/dist/server/lib/trace/tracer.js` (`recordSpanError`), `foundation/observability/src/errors.ts`,
`src/logger.ts`, `src/node/start.ts`, `node_modules/@opentelemetry/sdk-trace/dist/Span.mjs`.

- Next.js calls `span.recordException(error)` and `span.setStatus({ code: ERROR, message: error.message })` on its own
  spans; nothing in this package saw those calls.
- `describeError(error, "label")` already gives type, label and app frames for any thrown value; the SDK's
  `recordException` takes an object with `name`, `message` and `stack`.
- Span processors' `onStart` runs before the span is handed to the caller, so wrapping its methods there covers every
  later call. The pg instrumentation's own wrapper (pg-queries.ts) is applied later, in its request hook.
- The logger escapes line breaks in the message but appended `error=` text raw.
