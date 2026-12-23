---
change_id: llm-embedding-usage-missing
title: "llm: embedding usage is never NaN when the model reports no token count (issue #1969)"
status: archived
roadmap_item: null
issue: 1969
branch: claude/project-thread-upkgvf
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
`createEmbedder` hands out a finite token count on every path. When the embedding model reports no count
(Workers AI always, an OpenAI-compatible `/embeddings` server that answers without `usage`), the result's `usage` is 0
as documented, and the records say the count is missing, so an app can estimate instead of billing `NaN` or 0.

## Context
- Issue #1969 (no labels yet; area `pkg: llm`, type `bug`).
- `foundation/llm/src/embeddings.ts`: `callEmbeddings` passes `embedMany`'s `usage.tokens` through; AI SDK reports
  `NaN` when no batch reported usage, so `toUsage(NaN)`, `onUsage`, `onCall` and `getCostUsd` all see `NaN`.
- README already documents the wanted contract: `EmbedResult.usage` "0 when the provider reported none", `onUsage`
  "sees only the calls that reported usage", `LlmCallRecord.usage` "`null` when the provider reported none".

## Scope
- A token count that is not a finite number of 0 or more counts as not reported.
- Not reported: `EmbedResult.usage` is all 0 and the new `EmbedResult.usageReported` is `false`; `onUsage` is not
  called; `onCall` gets `usage: null`, `costUsd: null`; the span carries no usage.
- Tests with a Workers AI binding fake and an `/embeddings` answer without `usage`; README, CHANGELOG (Unreleased).
- Out of scope: estimating tokens from text length inside the package (option 2 of the issue); the release itself
  (the coordinator releases the batch).

## Decisions (auto)
- Option 1 of the issue (0 + a marker), not an estimate: the package cannot know the model's tokenizer, and the docs
  already promise "0 when not reported" plus `usage: null` on `onCall`. The marker on `onCall` is the existing `null`;
  `onUsage` keeps its documented rule (only calls that reported usage). `usageReported` on the result is additive.
- Empty `values` (no call): `usageReported: true`, the 0 is exact.
- Release level: a minor would be safe only if no dependent pins `^0.4.x` tightly; left to the coordinator's batch.

## Notes
- frame skipped: the issue names the defect, the cause and the acceptable fixes.
