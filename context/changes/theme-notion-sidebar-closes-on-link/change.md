---
change_id: theme-notion-sidebar-closes-on-link
title: "theme-notion: the phone Sidebar closes on a page link, and a link to the current page leaves no extra back (issue #2075)"
status: archived
roadmap_item: null
issue: 2075
branch: claude/project-thread-25s2c1
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
1. On a phone, `Sidebar` (a `Sheet`) closes itself when a same-origin link inside it is pressed, so the chosen page is
   not covered by the menu. A prop turns it off. Apps no longer wire `setOpenMobile(false)` on every link.
2. A window closed by a link to the page already shown goes back over its own history entry as usual, so one Back
   returns to the previous page. Closes #2075.

## Context
- Issue #2075 (`bug`, `pkg: theme-notion`), on theme-notion 0.67.0 with Next.js 16. Related #2032, #2035.
- `isLinkNavigation` in `src/lib/use-close-on-back.tsx` marks every same-origin link press as a navigation; the
  window then keeps its entry, expecting the router to push the new page over it. For the current address the router
  replaces the entry (or nothing happens), so the kept entry costs an extra Back.

## Constraints
- No dependency on `next`; the check works on the link's resolved URL.
- Existing #2035 behaviour (a link to another page keeps the window's entry) stays.
- Minor release: no workspace package depends on theme-notion.

## Notes
- `frame` skipped: the issue states the problem, the steps and the fix.
