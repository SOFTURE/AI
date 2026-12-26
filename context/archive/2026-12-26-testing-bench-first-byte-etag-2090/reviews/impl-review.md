---
change_id: testing-bench-first-byte-etag-2090
verdict: approved
---

# Implementation review

- Plan followed: the four proposal points of #2090 are in `sections.ts`, `server.ts`, `budgets.ts`, `report.ts`, all
  exported from `@softure-ai/testing/bench`; scenario lists, seeds and budgets stay in the app.
- Compatibility: new fields optional; `RequestScenario` keeps the 0.12.0 `{ path, init? }` shape as one member of the
  union; the report's columns only grow with a measured first byte (the 0.12.0 tests pass unchanged).
- Correctness: first byte taken when `fetch` resolves, in the same timed window; the request builder runs outside the
  timed window; `withCurrentCopy` refuses an error status or a missing `ETag`; the section's cookie reaches the
  builder's untimed request too.
- Failure path: every `client.request` of a section (routes, requests, a write's page) goes through `sendRequest`;
  a `BenchFailure` passes through unchanged; the 1 s wait only runs after a rejection.
- Tests: exact values everywhere except durations, which are compared by order on a delayed body.
- Gates: typecheck, lint, language, `vitest run foundation/testing tests/repo` green.

Verdict: approved.
