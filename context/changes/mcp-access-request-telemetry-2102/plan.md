---
change_id: mcp-access-request-telemetry-2102
status: in_progress
---

# Plan: method, tool, outcome and duration of each MCP request

Input: change.md, research.md. Complexity: medium (one module, one new file, one new dependency).

## Phase 1: telemetry in the endpoint

Files: `src/server/request-telemetry.ts` (new), `endpoint.ts`, `request-diagnostics.ts`, `server-factory.ts`,
`index.ts`, `package.json`.

- `createMcpEndpoint({ telemetry: true })` (off by default): sets `mcp.method.name`, `gen_ai.tool.name` (tools/call),
  `mcp.protocol.version` and `error.type` on the active span and records `mcp.server.operation.duration` (seconds) with
  `mcp.method.name`, `gen_ai.tool.name` and `error.type` through the global meter `@softure-ai/mcp-access`.
- Outcome from the answer: `ok`; `tool_error` (`result.isError`); `protocol_error` (a JSON-RPC `error`, `error.type`
  its integer code); `refused` (a non-2xx answer without a JSON-RPC error: auth, rate limit, session renewal,
  `error.type` the HTTP status). A batch counts as its worst answer. A stream is `ok` unless its status fails.
- Bounds: methods outside the known client-to-server set become `_OTHER` (`batch` is kept as its own value); a tool name the caller's access
  level does not serve becomes `_OTHER`; a refused request (no identity) records no tool. Served names come from the
  factory's `servedToolNames(identity)` (new, optional on `VersionedMcpServerFactory`, set by
  `createMcpServerFactory`) or one `listServedTools` per access level, cached, a failed read dropped from the cache.
- `McpRequestDiagnostic` gains `durationMs` and `outcome`, whenever diagnostics are on.
- Evidence: tests with an in-memory span exporter and an in-memory metric reader: a `tools/call`, a tool error, an
  unknown tool, an unknown method, a refused request, a `subscriptions/listen` stream, a batch; exact attributes and
  counts; no token, argument or session id in any attribute; nothing recorded without the option.

## Phase 2: docs, changelog, gates

README (a "Request telemetry" section with the series count), CHANGELOG `## Unreleased`. Gates: typecheck, lint,
`vitest run modules/mcp-access tests/repo`, build.

## Decisions (auto)

- One option `telemetry` for both the span attributes and the metric: the attributes need the body peek, which the
  endpoint does not pay for today; turning it on is one decision for the app.
- The metric lives in `mcp-access` (the issue's first proposal); observability is untouched.
- `_OTHER` (the OpenTelemetry fallback value) instead of `_other`.
- The tool label is bounded on the span too, so a span-to-metrics connector cannot create series either; the raw
  (sanitized) name stays in the diagnostics entry, as before.
- A batch is one record with `mcp.method.name` `batch`, a fixed value outside
  the client-sent set, so batches never mix with single calls.
- With telemetry or diagnostics on, a non-stream answer is read whole before it is returned: the SDK writes the
  result into an SSE body after returning the response, so this is the only way the duration covers the tool's work
  and the outcome can be read. The bytes are unchanged; streams are never held.
- `durationMs` in the diagnostics entry is rounded to a tenth of a millisecond; the histogram gets the raw value.
- Histogram buckets: the conventions' advice `[0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300]`.

## Progress

- [x] Phase 1: telemetry in the endpoint (`vitest run modules/mcp-access/tests/request-telemetry-2102.test.ts`: 12
  passed with an in-memory span exporter and metric reader: a served call, a 200 ms tool measured whole, `tool_error`,
  unserved and write-only tools as `_OTHER` with `-32602`, a hand-written factory, an unknown method `_OTHER` with
  `-32601`, a refused 401 without a tool, a batch, a `subscriptions/listen` stream, no secrets, nothing without the option)
- [x] Phase 2: docs, changelog, gates (README "Request telemetry", CHANGELOG `## Unreleased`; typecheck, ESLint,
  language, `vitest run modules/mcp-access` 47 files 625 tests, `vitest run tests/repo` 42 files green)
