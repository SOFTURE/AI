# Plan review: seo-markdown-bad-canonical

Verdict: approve. Both guards only change the failure path: a valid canonical link and a readable page answer exactly
as before, which the existing tests keep. The proxy's new catch reports like its two existing ones and answers `null`,
so the request falls through to the page. No API change, no new dependency.
