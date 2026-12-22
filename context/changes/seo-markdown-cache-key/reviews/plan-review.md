# Plan review: seo-markdown-cache-key

Verdict: approve. Keying by the fetched path makes the cached value a function of its key again, which removes the
regression without changing any path's answer. Checking `selfOrigin` at creation turns a per-request failure into a
startup error; the default is built from `PORT` and always valid. Catching a rejected render keeps the cache free of
failures, as for renders that answer `null`.
