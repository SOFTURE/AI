# Research: llm-schema-mismatch-billed-cost

## Findings
- `foundation/llm/src/create-llm.ts`: `runModelCall` pushes every finished step from `onStepEnd`; a rejected SDK call
  goes through `classifyFailure` and then `withFinishedSteps`.
- `classifyFailure` maps `NoObjectGeneratedError` to `llm.invalid_output` or `llm.output_truncated` with `usage` and
  `model` from the error; the error has no `providerMetadata`, so `providerCostUsd` stays undefined (`null` in records).
- `withFinishedSteps` returns any failed outcome that already has usage unchanged, so the steps' cost is never read.
- `sumProviderCost(steps)` returns `null` when no step reported a cost, so adding it never invents a figure; the price
  table still applies through `resolveCost` when it is `null`.
- `ToolChoiceViolationError` and other failures have no usage and already take everything from the steps.

## Options
1. Add `providerCostUsd: sumProviderCost(steps)` to a failed outcome that has usage but no provider cost (chosen,
   the issue's proposal).
2. Rebuild the whole outcome from the steps: would drop the error's model when the SDK reports it differently; no gain.
