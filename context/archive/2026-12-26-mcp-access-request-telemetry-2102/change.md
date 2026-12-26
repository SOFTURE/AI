---
change_id: mcp-access-request-telemetry-2102
title: "mcp-access: the method, the tool and the duration of each MCP request in traces and metrics (issue #2102)"
status: archived
archived_at: 2026-12-26
roadmap_item: null
issue: 2102
branch: claude/project-thread-1p5280
created: 2026-12-26
updated: 2026-12-26
---

## Intent

An app that serves its MCP endpoint through `createMcpEndpoint` / `createMcpRoute` sees, in its traces and metrics,
which JSON-RPC method and which tool each request was, how it ended and how long it took, as bounded series it can
put on a dashboard or an alert; and its diagnostics entries carry the same duration and outcome (#2102, labels
`enhancement`, `pkg: mcp-access`, `pkg: observability`).

## Scope

- `modules/mcp-access/src/server/` (endpoint, request diagnostics, a new request telemetry file, server factory).
- `modules/mcp-access/tests/` (a new telemetry test, the diagnostics test).
- `modules/mcp-access/package.json` (`@opentelemetry/api` dependency), README, CHANGELOG, the version bump at release.

## Constraints

- Off by default: an app that passes no new option serves exactly as 0.7.15 (no body peek, no span or metric).
- Never in a span attribute, a metric label or a diagnostics entry: arguments, the token, the session id, the identity.
- Every metric label is bounded: a tool name the server does not serve for the caller's access level and an unknown
  method are recorded as one fixed value.
- Runs under Node and Workers (`@opentelemetry/api` is the API only, a no-op without a registered provider).

## Notes

- Frame: skipped. The issue names the gap, the measured need, the proposal and the accepted alternative split.
- `@softure-ai/observability` is not changed: the issue allows the metric to live in `mcp-access`, and the endpoint
  records it itself through the global meter that observability registers.

## Done

- Request telemetry in `createMcpEndpoint` / `createMcpRoute` (`telemetry: true`): method, bounded tool, protocol
  version and error type on the active span, `mcp.server.operation.duration` by method, tool and error type; the
  diagnostics entry gains `outcome` and `durationMs`; `createMcpServerFactory` gains `servedToolNames` (#2102).
  Released with the next `@softure-ai/mcp-access` version.
