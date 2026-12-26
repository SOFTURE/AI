---
change_id: mcp-access-request-telemetry-2102
verdict: approved
---

# Implementation review

- Plan followed: `src/server/request-telemetry.ts` (labels, outcome, histogram, served-name cache), the endpoint's
  `telemetry` option, `servedToolNames` on `createMcpServerFactory`, `outcome` and `durationMs` on the diagnostics
  entry; exports from `@softure-ai/mcp-access/server`.
- Deviation found while testing, and fixed: the SDK answers a JSON-mode request as one SSE `message` event and returns
  the response before the handler finishes (a 300 ms tool: headers at 38 ms, body at 343 ms). Measuring at the
  response would have hidden the tool's work, and a JSON-only outcome reader would have seen every answer as `ok`. The
  endpoint now reads a non-stream answer whole (only with telemetry or diagnostics on) and parses SSE `data:` lines
  and JSON alike; `subscriptions/listen` and `events/stream` are never held (`JsonRpcSummary.isStream`, a batch
  included). A test proves the duration covers a 200 ms tool.
- Compatibility: without either option the request path is the 0.7.15 one (no peek, no read of the answer);
  `McpRequestDiagnostic` only gains fields; `servedToolNames` is optional on the interface.
- Bounds and privacy: the tool label is checked against the served names of the caller's access level (a write tool
  on a read-only token is `_OTHER`), methods against the client-to-server set; a refused request records no tool; a test
  checks that no argument, token, session id or unserved name reaches a span or a label.
- Failure paths: a throwing recorder or a failed served-name read is logged by kind and never changes the answer; a
  failed read is dropped from the cache.
- Gates: typecheck, ESLint, language, `vitest run modules/mcp-access` (625 tests), `vitest run tests/repo` green.

Verdict: approved.
