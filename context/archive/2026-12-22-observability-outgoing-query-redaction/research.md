---
change_id: observability-outgoing-query-redaction
---

# Research: observability-outgoing-query-redaction

Sources: `foundation/observability/src/node/start.ts`, `src/node/stable-http-attributes.ts`,
`node_modules/@opentelemetry/instrumentation-undici/dist/undici.mjs` and `redact-url.mjs` (0.37),
`node_modules/@opentelemetry/instrumentation-http/dist/utils.mjs` (0.303), `tests/start.test.ts`.

- undici sets `url.full` (`redactUrl`: credentials only) and `url.query` (`redactQueryString`: a fixed list such as
  `sig`, `Signature`), so `api_key` passes through. http's `getAbsoluteUrl` redacts only `redactedQueryParams`.
- Both instrumentations name client spans by method only, and set `url.path` without the query.
- The processor sits before the `BatchSpanProcessor`, so its `onEnding` edits reach the exporter.
- `start.test.ts` exports to an in-process OTLP receiver; an outgoing request to the test app inside an active span
  produces client spans for both `fetch` and `node:http`.
