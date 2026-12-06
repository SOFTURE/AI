# Research: theme-notion-sidebar-collapse-toggle-1676

## Findings
- `themes/theme-notion/src/ui/sidebar.tsx` (client module) keeps `SIDEBAR_COOKIE_NAME = "sidebar_state"` and
  `SIDEBAR_COOKIE_MAX_AGE = 7 days` private; `setOpen` writes `sidebar_state=<true|false>` only when the sidebar is
  uncontrolled (no `onOpenChange`). `SidebarProvider defaultOpen` is the only way to start folded.
- `tests/repo/themes.test.ts` forbids value exports (constants, helpers) from a `"use client"` module (issue #1005: a
  Server Component gets a client reference and calling it throws). So the cookie name and the reader live in a plain
  module, re-exported from the package root.
- `SidebarTrigger` uses `toggleSidebar`, which on a phone toggles the sheet; the new toggle uses `setOpen(!open)`
  (desktop state only) and is hidden below `md`, where the `Sidebar` itself is a sheet (`md:block` desktop box).
- `lucide-react` has `PanelLeftCloseIcon` and `PanelLeftOpenIcon`. Copy goes in `src/messages/en.ts`
  (`sidebar.collapse`, `sidebar.expand`); the README "Copy" list names every label prop.
- Browsers cap `max-age` at 400 days (RFC 6265bis), so 400 days is the longest a cookie can be kept.
- `AsidePanelProvider` passes `open` / `onOpenChange` to `SidebarProvider`, so it writes no cookie; out of scope.
- No workspace package depends on `@softure-ai/theme-notion` through a version range: a minor release breaks nothing.
