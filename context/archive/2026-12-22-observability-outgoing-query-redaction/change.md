---
change_id: observability-outgoing-query-redaction
title: "observability: outgoing request spans drop the query string"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Part of the package review in issue #1876 (third of three observability changes). Server spans lose their query
string since 0.8.16, but a client span for an outgoing `fetch` or `node:http` request still exported the full URL with
its query, and a query can carry an API key or a token. Client spans must keep the URL without the query and say only
that there was one (`url.query=REDACTED`).

## Context
- `startObservability` registers `UndiciInstrumentation` with no config and `HttpInstrumentation` with only an
  incoming-span hook. undici redacts a short fixed list of parameter names; http redacts a configurable list.
- `StableHttpAttributesProcessor` already runs on every exported span and strips the query of server spans in
  `onEnding`.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.

## Decisions (auto)
- Done in `StableHttpAttributesProcessor.onEnding` for `CLIENT` spans instead of two instrumentation hooks: one place
  covers undici, `node:http` and any other client instrumentation, and it is installed wherever traces are exported.
  `url.full` and legacy `http.url` are cut at `?`; `url.query` becomes `REDACTED` when the span had a query.
- Released as a patch with the other two #1876 observability changes.
