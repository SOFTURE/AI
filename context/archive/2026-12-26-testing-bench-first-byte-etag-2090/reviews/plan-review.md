---
change_id: testing-bench-first-byte-etag-2090
verdict: approved
---

# Plan review

- Intent covered: the four proposal points map to phases 1 to 3 (first byte with budget and column, request functions
  with `withCurrentCopy`, a named cause with the server's state, `prepare` / `setup` on `benchRequests`).
- Compatibility: every new field is optional; `RequestScenario` widens to a union whose first member is the 0.12.0
  shape; `Metric` gains members (a widening); the table only grows when a first byte is measured.
- Layering: no new dependency; the cause is read from `error.cause` without importing undici.
- Tests: durations are compared only by order (first byte below full time on a delayed body), everything else exact.
- Risk: `Object.fromEntries` folds repeated headers into one joined value; fine for `ETag`, documented.

Verdict: approved.
