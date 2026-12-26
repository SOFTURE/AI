---
change_id: mcp-access-request-telemetry-2102
verdict: approved
---

# Plan review

- Intent covered: proposal 1 (span attributes), 2 (histogram behind an option, streams under their own method),
  3 (bounded tool and method labels), 4 (`durationMs` on the diagnostics entry, plus the outcome), 5 (README and a test
  against in-memory exporters) map to phases 1 and 2.
- Compatibility: the option is off by default and the 0.7.15 path is unchanged without it; `McpRequestDiagnostic`
  only gains fields; `servedToolNames` is optional on `VersionedMcpServerFactory`, so hand-written factories compile.
- Privacy: only the method, the bounded tool name, the protocol version and the error type leave the endpoint.
- Runtime: `@opentelemetry/api` runs under Workers; `performance.now()` is available in both runtimes.
- Risk: reading a JSON answer clone costs a parse of the answer, only when telemetry or diagnostics are on; a stream
  is never cloned. Documented.
- Batches: one record under `batch`, a fixed value, so they never mix with single calls.

Verdict: approved.
