# Research: analytics-funnel-rate-limit

- `countBeacon` / `countPixel` -> `readVisit` (Referer and Sec-Fetch-Site from the client) -> `countStep`
  -> `recordFunnelStepQuietly` -> one `INSERT ... ON CONFLICT` with a `count(distinct)` subquery.
- The origin check is a noise filter only; a forged Referer passes it.
- `@softure-ai/security` `consumeRateLimit` is a fixed window in the database keyed by bucket and client
  key: one more write per request and a stored client identifier. Not fit here.
- A limiter keyed by step needs no client data. Steps are capped at 32 per funnel, so a map per config
  is bounded. Unknown steps are dropped before any counting, so they never reach the limiter.
- The context carries a clock (`ctx.clock`), so the limiter can be driven by the test clock.
- Under several processes or instances each has its own bucket: the limit multiplies by the instance
  count, which still bounds the write rate.
