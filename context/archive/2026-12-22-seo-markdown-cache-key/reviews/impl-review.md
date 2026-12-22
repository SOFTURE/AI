# Implementation review: seo-markdown-cache-key

Verdict: approve. The cache key is now the path the render fetches, so a cached value always belongs to its key; a
redirecting variant keeps its own redirect and the page renders as itself. `selfOrigin` is resolved once and refused
at creation unless it is an http(s) origin alone. The cache wraps the render so a rejection is reported and answers
`null`, and the `null` result drops the entry as before. README's limitation now states the cache period.
