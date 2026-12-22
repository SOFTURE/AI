# Implementation review: crawler-robots-memory-and-unreachable

Verdict: approve. `parseRobots` keeps at most 5000 rules and copies each kept pattern, so a cached rule does not hold
the whole robots.txt text as a parent string. The cache tracks an estimated byte total and drops the oldest entries
past `maxEntries` or `maxCacheBytes`. A 5xx, a timeout or a network failure gives `unreachable` (cached for at most 5
minutes); a too large, blocked or invalid robots.txt keeps the old "allow" reading, since the page fetch refuses those
URLs itself. The handler retries an unreachable robots.txt through the existing transient path. Concurrent checks
share one in-flight read, removed when it settles. Each behaviour has a test that failed before the change.
