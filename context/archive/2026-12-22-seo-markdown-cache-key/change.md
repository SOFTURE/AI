---
change_id: seo-markdown-cache-key
title: "seo: the Markdown answer is kept per requested path, so a trailing-slash redirect cannot stand in for the page"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-3pu57l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A cached Markdown answer must be the answer for the path that was rendered. Since 0.2.8 the cache is keyed by the
canonical URL while the render uses the requested path, so a variant of a path (a trailing slash the app redirects)
can store its redirect under the canonical page and make the page answer with a redirect to itself.

## Context
- `createPageMarkdown` (0.2.8, `seo-markdown-render-cache`) keeps each render for `cacheSeconds`.
- `selfOrigin` is read on every render; an invalid one throws inside the render, and a rejected render stays cached.

## Scope
- The render cache is keyed by the requested path, the same path the render fetches.
- `selfOrigin` (given or the default) is checked when the piece is created; an invalid one is refused.
- A render that rejects is reported through `onError`, answers `null` and is not kept.
- README: the stale limitation line about rendering on every request. CHANGELOG `## 0.2.9`, version bump.

## Decisions (auto)
- Key by the requested path rather than render the canonical path: each path keeps the answer it has today (a
  trailing-slash variant still answers with the app's redirect), and the cache stays bounded by its size limit.

## Notes
- research skipped: the regression is in one function written in the change before.
- frame skipped: a review finding names the behaviour.
