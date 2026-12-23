# Implementation review: llm-schema-mismatch-billed-cost

Verdict: approve.
- `withFinishedSteps` now fills only a missing provider cost on a failure that already has usage; the error's usage and
  model stay, answered calls and timeouts are untouched.
- `sumProviderCost` gives `null` without a reported cost, so the price table still applies (tested); a provider cost of
  0 on the step is kept as 0, as for an answered call.
- Both codes the issue names are covered: `llm.invalid_output` from a schema mismatch and `llm.output_truncated` from
  a cut structured answer, through `onCall` and `onUsage`.
- CHANGELOG under `## Unreleased`; no version bump in this change.
