# Plan review: seo-site-path-check

Verdict: approve. One predicate replaces three copies, so the options, the canonical URL and the sitemap agree. Paths
an app writes (`/`, `/pricing`, `/blog/a-b`, robots patterns such as `/*?`) still pass; only values a parser would move
to another host, or that hold whitespace, are refused. The proxy guard drops only repeated trailing slashes.
