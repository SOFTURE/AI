# Plan review: crawler-robots-memory-and-unreachable

Verdict: approve. Each finding has its own failing test. The byte estimate is an upper-bound heuristic (pattern
characters as UTF-16 plus a fixed per-rule overhead), enough to keep the cache bounded without measuring the heap.
Retrying an unreachable robots.txt reuses the existing transient path, so `transientRetries` and the source's delay
bound it. `isAllowed` stays for callers that use it; the handler moves to `check`.
