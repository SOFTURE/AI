---
change_id: mcp-access-request-telemetry-2102
---

# Research

## Current code

- `src/server/endpoint.ts`: `createMcpEndpoint` peeks the body (`readJsonRpcSummary`) only when `diagnostics` is on,
  then serves (client id, auth, rate limit, sessions, `handler.fetch` with `responseMode: "json"`), then reports one
  `McpRequestDiagnostic` with method, tool, session facts and status. No duration, no outcome, no span or metric.
- `src/server/request-diagnostics.ts`: the summary reader (method, tool of `tools/call`, `"batch"` for an array),
  sanitizing to 128 characters without control characters.
- `src/server/server-factory.ts`: `createMcpServerFactory` measures the tools per access level (`canWrite`) once and
  caches the promise; the measured `ServedTool[]` hold the tool names, including `get_server_info`.
- `src/server/tool-list.ts`: `listServedTools(createServer)` lists a factory's tools with one stateless `tools/list`.
- `src/next/route.ts`: `createMcpRoute(options)` passes `McpEndpointOptions` straight to `createMcpEndpoint`.
- `@modelcontextprotocol/server` 2.6.0: `subscriptions/listen` is always answered as an SSE stream, even in JSON mode;
  every other answer is JSON (an object, an array for a batch, an empty 202 for notifications).
- `@opentelemetry/api` ^1.10.0 is already a dependency of `llm` and `backup`; `@opentelemetry/sdk-metrics` and
  `sdk-trace` are in the root `node_modules` (dev, through observability) for an in-memory exporter in tests.

## OpenTelemetry MCP semantic conventions

- Metric `mcp.server.operation.duration`, histogram, unit `s`, attributes `mcp.method.name`, `gen_ai.tool.name`,
  `error.type` (on failure: `tool_error` for a tool result with `isError`, the JSON-RPC error code otherwise).
- Span attributes of the same names; `mcp.protocol.version`. `_OTHER` is the conventions' value for a value outside
  the known set.
- The metrics API has no proxy meter: a meter taken before the SDK registers stays a no-op, so the histogram is
  created on the first record, not when the endpoint is built.

## Findings

- In Next.js the active span inside a route handler is Next's handler span, a child of the server span that
  `@softure-ai/observability` turns into `http.server.request.duration`; the attributes land on the span the handler
  runs in. The per-tool series therefore comes from the new histogram, not from the route metric.
- The outcome needs the answer: a JSON answer is already whole when `handler.fetch` resolves, so a clone is read
  after the duration is taken; a stream (`subscriptions/listen`) is never read, its duration ends at the headers.
- A tool label bound needs the served names per access level: from the measurement of `createMcpServerFactory`, else
  one `listServedTools` of the factory per access level, cached like the version.
