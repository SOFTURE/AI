---
change_id: blog-slug-guard
title: "blog: a path segment that is not a slug is answered without a read"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-u1w0ak
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
The article and term pages and the article's OG route read a text by the slug in the request path. A segment that
can never be a slug (not kebab-case, or longer than 100 characters) still costs a database read and a new entry in
the data cache. Such a segment should be answered as "no text" before any read.

## Context
- `getTextBySlug` (`src/next/data.ts`) reads through `unstable_cache`, keyed by the slug.
- `isSlug` (`src/pages/paths.ts`) already holds the rule the file parser uses (kebab-case, at most 100 characters);
  the proxy's `matchBlogPath` checks it, the pages and the OG route do not.

## Scope
- Export `isSlug` from `src/pages/paths.ts` (internal module, not a new public export).
- `getTextBySlug` returns `null` before the cached read when the slug fails `isSlug`; the pages then answer 404 and
  the OG route draws the blog's own card, as for an unknown slug.
- CHANGELOG entry and a patch version.
- Out of scope: other packages' findings of the same review.

## Decisions (auto)
- Guard in `getTextBySlug`, the one place every caller (four page functions, the OG route) goes through, rather than
  in each caller.
- Patch release: no API change.

## Notes
- research skipped: the finding names the files and the fix; the code read for this change is two functions.
- frame skipped: the problem is a missing input check, not in doubt.
