---
change_id: llm-tools-steps-1835
verdict: approved
---

# Implementation review: llm-tools-steps-1835

- Calls without `tools` pass the same options to the SDK as before (no `tools`, `stopWhen`, `prepareStep`) and add no
  span attribute or event; the existing 105 tests pass unchanged.
- The provider cost now sums `answer.steps`; for one step it equals the last step's metadata, as before.
- `withFinishedSteps` only fills usage where the failure carried none, so `NoObjectGeneratedError`'s own usage wins.
- Span events hold tool names, ids, step numbers and outcomes; inputs and results never reach the span (asserted).
- `sumUsage` / `sumProviderCost` moved to `usage.ts` and shared with `streamChat`, no behaviour change there.
- Acceptance of #1835 met. Verdict: approved.
