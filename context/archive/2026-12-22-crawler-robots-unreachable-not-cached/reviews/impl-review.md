# Implementation review: crawler-robots-unreachable-not-cached

Verdict: approve. An unreachable read is returned to the checks waiting on it and never stored, so each transient
retry makes a real read; the crawl test proves a task survives two 503s and finishes once robots.txt is back. The
test helper keeps its handlers across runs, as a worker does, which is what exposed the cached verdict; the other
crawler tests pass with it. Over 5000 rules `parseRobots` returns `DISALLOW_ALL`. `check` is optional and the handler
falls back to `isAllowed`; `createRobotsChecker` still returns both. README and CHANGELOG 0.1.6 updated.
