---
change_id: observability-next-fetch-span-name
title: "observability: Next.js fetch spans lose the query in their name"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Second review round of issue #1876 (first of two observability changes). 0.8.18 cuts the query from a client span's
`url.full` and `http.url`, but Next.js names its server-side `fetch` span `fetch GET <full URL>` and repeats the name
in `next.span_name`, so the query still reached the trace store. The name and that attribute must lose it too.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.

## Decisions (auto)
- `StableHttpAttributesProcessor` cuts every `?...` run (up to whitespace) from a client span's name and
  `next.span_name`, and sets `url.query=REDACTED` when it did.
- Released as a patch with the second #1876 observability change.
