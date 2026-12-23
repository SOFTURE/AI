# Plan: llm-schema-mismatch-billed-cost

## Approach
One phase, red test first.

## Phases
### Phase 1: provider cost on NoObjectGeneratedError failures
- Tests first (`foundation/llm/tests/provider-cost-no-object-2003.test.ts`): a schema mismatch with a billed answer
  gives `onCall` and `onUsage` `llm.invalid_output` with the billed cost and `costSource: "provider"`; the same for a
  truncated structured answer (`llm.output_truncated`); with no billed cost and a price table, the table's figure
  stays.
- `withFinishedSteps`: a failed outcome with usage and no `providerCostUsd` gets `sumProviderCost(steps)`.
- CHANGELOG `## Unreleased`.
- Done when: `npx vitest run foundation/llm`, `npm run typecheck`, `npm run lint` pass.

## Progress
- [x] Phase 1: provider cost on NoObjectGeneratedError failures (5184982; red first: the two new billed-cost tests got `null, null` for cost and source; after: `npx vitest run foundation/llm` 124 passed, `npm run typecheck` and ESLint green)
