# Plan review: blog-markdown-read-cache

Verdict: approve. The Markdown piece gets the cache shape the redirect piece already has, with the same defaults, so
a publish shows in both after the same time. Caching `null` is needed for the bound to matter (made-up slugs are the
case). The tests observe reads, eviction and failure through public options. The split of pass decisions is a small
change inside the decider with its own test.
