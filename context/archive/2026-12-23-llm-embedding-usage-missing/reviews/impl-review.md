# Implementation review: llm-embedding-usage-missing

Verdict: approve. `readReportedTokens` is the single place a count becomes "not reported", so the result, the price
table, the span, `onUsage` and `onCall` cannot disagree. A failure after an answer (`llm.invalid_output` on wrong
dimensions) carries the same `number | null`, so it records usage only when it was reported. The empty-input path
marks its exact 0 as reported. `usageReported` is additive; no other package in the repository reads `EmbedResult`.
README, adapter comment and CHANGELOG (Unreleased) describe the new contract. Every plan criterion has evidence on the
Progress item.
