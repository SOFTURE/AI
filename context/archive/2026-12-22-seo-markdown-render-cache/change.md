---
change_id: seo-markdown-render-cache
title: "seo: the Markdown answer reuses a recent render, caps the page it reads and releases unused bodies"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-3pu57l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Answering a page as Markdown must cost the app's server about as much as one ordinary page view per page, not one
full render per request, and must never read an unbounded page into memory.

## Context
- `createPageMarkdown` renders every Markdown request with a `no-store` request to the app's own server and reads the
  whole body with `text()`; a render it does not use (a redirect, an error status, not HTML) keeps its body open.
- The render is anonymous (no cookie, no authorization), so its result depends only on the path.
- `cacheSeconds` already sets how long the sitemap's pages are kept.

## Scope
- The converted answer of each page (Markdown with its status, or a redirect) is kept for `cacheSeconds` per
  canonical URL, at most a bounded number of pages; concurrent requests for one page share one render; a render that
  ends in no answer is not kept. `cacheSeconds: 0` renders on every request, as before.
- A new option `maxHtmlBytes` (default 5 MiB) caps the page read; a larger page is reported through `onError` and
  left to the page.
- Every body the piece does not read is cancelled.
- README: the sitemap values that are escaped, the contributor fields that are dropped, the new option;
  `createPageMarkdown`'s doc names the `onError` path. CHANGELOG released as 0.2.8 (0.2.7 is already tagged for release).

## Decisions (auto)
- Reuse `cacheSeconds` for the render cache instead of a second option: one freshness setting for the whole piece.
- 500 pages at most, oldest evicted first: bounded memory without another option.
- 5 MiB default cap: far above a real page, far below what hurts a server.

## Notes
- research skipped: one file read in full; the sitemap cache next to it is the pattern.
- frame skipped: a review finding names the behaviour.
