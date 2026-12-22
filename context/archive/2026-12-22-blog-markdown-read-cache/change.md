---
change_id: blog-markdown-read-cache
title: "blog: the Markdown proxy keeps its reads in a bounded cache"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-u1w0ak
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`createBlogMarkdown` runs in the app's proxy on every request that asks for Markdown and reads the database each
time, while the redirect piece next to it keeps its decisions in a bounded cache. The Markdown piece should keep its
reads the same way: one read per slug per TTL, a bounded number of entries, an unknown slug remembered too.

## Context
- `createCachedBlogPathDecider` (`src/pages/redirects.ts`) keeps decisions for `ttlMs` (60 s) in a map of at most
  `maxEntries` (500), dropping the oldest; a failed lookup is not remembered.
- Its "pass" decisions (unknown paths) share the map with redirects and 410s, so made-up paths push the real
  decisions out.
- The README's custom-page example reads `getTextBySlug`; since 0.5.7 it answers a non-slug as no text without a read.

## Scope
- One small bounded TTL map (`src/pages/bounded-cache.ts`) used by both pieces.
- `createBlogMarkdown` caches the published row (or `null`) per slug (the kind is checked after the read, as before); options `ttlMs`, `maxEntries`, `now`;
  `createBlogProxy` passes them on. A failed read is not remembered.
- The decider keeps "pass" decisions in their own map, so made-up paths never push out a redirect or a 410.
- README: the Markdown piece's cache, and the `getTextBySlug` guard line. CHANGELOG, patch version.

## Decisions (auto)
- Same defaults as the decider (60 s, 500 entries): one setting for the proxy, the same staleness after a publish.
- The Markdown response keeps `cache-control: private`: the cache is in the process, not shared.
- Patch release: optional options only.

## Notes
- research skipped: the finding names the file and the pattern to reuse; the code read is the two proxy pieces.
- frame skipped: the problem (a read per request) is plain.
