# Implementation review: seo-markdown-bad-canonical

Verdict: approve. The diff matches the plan. `buildFrontmatter` resolves a canonical link only when it parses against
the base, otherwise it keeps the given URL; with no base and no URL the existing error still names the missing `url`.
The proxy reports a failing read or conversion once through `onError` and answers `null`, like its render failure.
