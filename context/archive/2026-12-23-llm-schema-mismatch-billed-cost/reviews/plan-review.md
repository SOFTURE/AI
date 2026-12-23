# Plan review: llm-schema-mismatch-billed-cost

Verdict: approve. The fix is local to `withFinishedSteps` and only fills a cost that is missing, so answered calls,
timeouts and failures without usage keep their path. `sumProviderCost` returns `null` without a reported cost, so the
price-table fallback is unchanged (covered by a test). The red tests reproduce the issue's case through the public
hooks, and the truncated case covers the second code the issue names.
