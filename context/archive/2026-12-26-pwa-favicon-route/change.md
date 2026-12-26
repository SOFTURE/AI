---
change_id: pwa-favicon-route
title: "pwa: serve the tab icon at /favicon.ico"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-2heiho
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`createFaviconRoute(options)` in `@softure-ai/pwa/next` answers `GET /favicon.ico` with the registry's tab icon
(`icon-32.png`), drawn with the same options as the icon route, so a browser that asks for that address on its own no
longer gets a 404.

## Context
- An adopting app's end-to-end suite fails one random test of about 240 on most runs: the browser logs "Failed to
  load resource: ... 404" for `http://localhost:<port>/favicon.ico` (named once the app logged failed resources).
- The package declares icons only through `getIconMetadata()` (`/pwa/icons/<name>`); nothing answers
  `/favicon.ico`. Next streams a dynamic page's metadata after the document's first bytes, and Chromium asks for
  `/favicon.ico` when it finds no icon link at the moment it looks. Every app on the package has the gap, production
  included.

## Constraints
- The icon is the app's own mark and colours: the favicon is the same bytes as `/pwa/icons/icon-32.png`.
- Additive exports only: a minor release before 1.0 is not needed; a patch keeps every `^0.11` range.
- Outside `/pwa`: a tab sends the page's cookies, so no access proxy bypass changes.

## Notes
- `frame` skipped: the request and its 404 are observed; the fix is the missing route.
