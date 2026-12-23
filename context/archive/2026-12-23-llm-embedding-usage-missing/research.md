# Research: llm-embedding-usage-missing

## Findings
- `embedding-models.ts`: `workersAiEmbeddingModel.doEmbed` returns no `usage`; `openAiCompatibleEmbeddingModel` returns
  `usage` only when `readTokens` finds a finite count of 0 or more.
- AI SDK `embedMany` (ai 7.1.x) sums batch usage and yields `usage.tokens = NaN` when the model gave none
  (reproduced by the issue on master 139e89f).
- `embeddings.ts`: the outcome carries `tokens: number`; `toUsage(tokens)` feeds the result, `getCostUsd`, the span,
  `onUsage` and `onCall`. The timeout path already models "no usage" as `undefined` and skips `onUsage`, giving
  `onCall` `usage: null`. Reusing that path for "answered without a count" keeps one rule.
- `LlmCallRecord.usage` is typed `LlmUsage | null`; `UsageRecord.usage` is non-null, so `onUsage` must be skipped.
- Consumers inside the repository: `grep embedTexts` finds only llm's own tests and README; no package reads
  `EmbedResult.usage`.

## Risks
- An app that bills from `onUsage` stops getting a record for Workers AI calls; before it got `NaN`, which its ledger
  refused anyway (the issue). `onCall` still fires for every call, with `usage: null`, as documented.
