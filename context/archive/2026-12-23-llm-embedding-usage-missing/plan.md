# Plan: llm-embedding-usage-missing

## Approach
One phase, tests first: Workers AI and `/embeddings`-without-usage tests that assert a finite result usage,
`usageReported: false`, no `onUsage`, `onCall` with `usage: null` and `costUsd: null` even with a price; then the fix in
`embeddings.ts`.

## Phases
### Phase 1: missing token count is not NaN
- Tests first in `foundation/llm/tests/embed-texts.test.ts` (fail before: `inputTokens` is NaN).
- `embeddings.ts`: outcome `tokens: number | null`; `readReportedTokens` maps a non-finite or negative count to `null`;
  usage `undefined` when `null`; result `usage: toUsage(tokens ?? 0)`, `usageReported: tokens !== null`.
- `embedding-models.ts` comment, README (result shape, adapter row), CHANGELOG `## Unreleased`.
- Done when: llm tests, typecheck and lint pass.

## Progress
- [x] Phase 1: missing token count is not NaN (7f8ae6f; red first: 3 tests failed with `inputTokens` NaN and no `usageReported`; after: `npx vitest run foundation/llm` 121 passed, `npm run typecheck`, ESLint and the language gate green)
