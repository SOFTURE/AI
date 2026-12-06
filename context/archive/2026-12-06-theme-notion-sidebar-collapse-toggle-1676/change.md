---
change_id: theme-notion-sidebar-collapse-toggle-1676
title: "theme-notion: sidebar collapse toggle and a server reader of the kept sidebar state (issue #1676)"
status: archived
roadmap_item: null
issue: 1676
branch: claude/project-thread-jmqoqk
created: 2026-12-06
updated: 2026-12-06
archived_at: 2026-12-06
---

## Intent
An adopting app folds its desktop menu to a rail of icons with a ready toggle from `@softure-ai/theme-notion`, and its
server renders the menu in the state the user left it, without hard-coding the cookie name. Issue #1676
(`enhancement`, `pkg: theme-notion`).

## Context
0.54.0 ships `Sidebar collapsible="icon"`, `SidebarProvider` (Ctrl/Cmd+B, `sidebar_state` cookie for 7 days) and
`SidebarMenuButton tooltip`, but no toggle named for what it does next and no exported cookie name or reader. Two
adopting apps carry a local copy of both; one writes its own 400-day cookie.

## Scope
- `SidebarCollapseToggle` (client): "Collapse menu" / "Expand menu" from the theme's dictionary (`collapseLabel`,
  `expandLabel` override), `aria-expanded`, `aria-keyshortcuts="Control+B Meta+B"`, `PanelLeftClose` /
  `PanelLeftOpen` icon, hidden below `md` (`max-md:hidden`), meant for `SidebarHeader`.
- Plain module `sidebar-state.ts`: `SIDEBAR_STATE_COOKIE`, `SIDEBAR_STATE_MAX_AGE` (400 days) and
  `readSidebarDefaultOpen(value)` (only `"false"` folds); `SidebarProvider` writes the cookie with them.
- Tests, README, CHANGELOG, artifact NOTION · Design System, minor release of theme-notion.
- Out of scope: `AsidePanelProvider` (it controls the sidebar itself and keeps no cookie).

## Notes
- frame skipped: the issue names the gap, the evidence from two apps and the API.
- Archived 2026-12-06: `SidebarCollapseToggle`, `SIDEBAR_STATE_COOKIE`, `SIDEBAR_STATE_MAX_AGE` (400 days) and
  `readSidebarDefaultOpen`, with tests, gallery case, README and CHANGELOG.

## Done
`@softure-ai/theme-notion` ships `SidebarCollapseToggle` for the top of the desktop menu and exports the kept state's
cookie name and `readSidebarDefaultOpen`, so an app renders the menu folded or open on the first server render and
drops its local toggle and cookie; the choice is kept for 400 days.
