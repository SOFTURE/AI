---
change_id: theme-notion-back-link-navigation
title: "theme-notion: a link inside a window is not undone by the window's back layer"
status: archived
roadmap_item: null
issue: 2035
branch: claude/theme-notion-back-link-navigation
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
A link inside a `Sheet` or `Dialog` (a phone menu's section links) lands on its page. Since 0.65.0 the window closed on
the tap, its `history.go(-1)` arrived after the router's push and undid the navigation (#2035).

## Context
- Found by an adopting app's e2e suite: tapping a section link in the sheet menu ended on the previous page.
- A router such as Next.js pushes the new page's entry only once its data arrives, so the window cannot wait for it.

## Scope
- `src/lib/back-layers.ts`: `noteLinkNavigation()`; a window released within a second of it keeps its entry; any
  `popstate` that lands on an entry whose window is no longer open steps over it.
- `src/lib/use-close-on-back.tsx`: one capture-phase click listener notes same-origin link clicks.
- Tests, README, CHANGELOG, version 0.65.2.

## Decisions (auto)
- Leave the entry and step over it later, instead of trying to cancel or delay the going back: the router's push time is
  unknown, and a stale entry is a duplicate of the page below it.
- The link's note counts for the windows closed in that step only (cleared in a microtask after the first release) and
  expires after one second.
- Going forward onto a stale entry also steps back over it: the browser gives no direction, and forward is rare.

## Notes
- research and frame skipped: the cause was read off the failing e2e run and the 0.65.0 code.

## Done
A window closed by a same-origin link keeps its entry; the back gesture steps over entries of windows no longer open,
so no navigation is undone and no extra back step is left. Nested windows too. 0.65.2.
