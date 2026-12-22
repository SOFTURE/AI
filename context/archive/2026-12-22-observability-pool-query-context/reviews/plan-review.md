---
change_id: observability-pool-query-context
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-pool-query-context

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Warning | Wrapping `Pool.prototype.connect` outside the instrumentation would stack a wrapper on every disable and enable, because the instrumentation only unwraps its own. | Taken: the binding goes inside the instrumentation's patch function. |
| 2 | Check | The instance is shared on globalThis and may come from an earlier start; the replacement is applied once per instance and before `enable()`, which re-patches loaded modules. | No change. |
| 3 | Check | The test must make the second query wait for the first one's client (`max: 1`) and run each under its own request. | No change. |
