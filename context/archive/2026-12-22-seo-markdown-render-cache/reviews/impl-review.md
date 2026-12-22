# Implementation review: seo-markdown-render-cache

Verdict: approve. The diff matches the plan. The render moved out of the request handler unchanged in behaviour and
now sits behind a per-canonical-URL cache of pending renders: entries expire after `cacheSeconds`, the oldest is
dropped past 500, and a render that ends in no answer is removed (only if it is still the current entry), so a
failure is retried. The body is read through a bounded reader that refuses a declared or streamed size over
`maxHtmlBytes` and cancels the stream; redirects and unused statuses cancel their bodies. `cacheSeconds: 0` bypasses
the cache. README and CHANGELOG describe the option and the earlier two fixes.
