# Implementation review: crawler-robots-cache-limit

Verdict: approve. The diff matches the plan: `createRobotsChecker` takes an optional `maxEntries` (default 1000, at
least 1), and storing an entry drops expired entries, then the oldest while the cache is full; a hit stores nothing.
The new test failed before the change and passes after it; the other crawler tests are green. README and CHANGELOG
0.1.3 say what an app sees.
