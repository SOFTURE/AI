# Plan review: llm-embedding-usage-missing

Verdict: approve. The fix reuses the timeout path's "no usage" handling, so `onUsage` and `onCall` follow the rules the
README already states, and the result's documented 0 becomes true. `usageReported` is additive, so existing callers
compile. Tests cover both built-in adapters and the price-table case (no `NaN` cost). Red-first is concrete: the new
assertions fail on master with `NaN`.
