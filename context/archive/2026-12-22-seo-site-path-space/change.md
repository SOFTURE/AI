---
change_id: seo-site-path-space
title: "seo: a path with a space is a path on the site again"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-3pu57l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
0.2.10's path rule refuses a space, so `buildCanonicalUrl` throws where it used to encode the space; one such page
breaks the blog's page metadata, `getCanonicalUrl` and a whole IndexNow batch.

## Scope
- `isSitePath` accepts a space; a backslash and control characters stay refused. Hints and errors follow.
- CHANGELOG, version bump 0.2.11.

## Decisions (auto)
- Accept only the space back: it is the character a real path can hold unencoded and the URL parser keeps on the host.

## Notes
- research skipped: a one-character rule change in `src/site-path.ts`.
- frame skipped: a review finding names the behaviour.
