# Plan review: seo-markdown-render-cache

Verdict: approve. Caching is safe because the render carries no visitor credentials, so one path has one answer; the
key is the canonical URL, the same key the sitemap check uses. The cache stores the pending render, so concurrent
requests cannot start several. Nothing that failed is kept, so a transient error is retried on the next request.
`cacheSeconds: 0` keeps the old behaviour. The new option is additive.
