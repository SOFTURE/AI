---
change_id: first-view-script-deferred
title: "theme-notion, security, ui: the sidebar's tooltip and the toasts load when first needed, csp-client drops zod, no star over a client module"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-he0zgn
created: 2026-12-29
updated: 2026-12-29
archived_at: 2026-12-29
---

## Intent
An app's first view stops paying for three things it does not draw: the collapsed sidebar's tooltip with its
positioning library, the toast stack, and zod on screens that parse nothing. And no package entry re-exports a
`"use client"` module with a star, so the bundler can narrow every entry to the names in use.

## Context
- Measured in an adopting app (its production build, gzip): the panel's screens carry Radix tooltip (12.4 KB) and
  floating-ui (23.1 KB, shared with select and popover where a screen draws them) because `SidebarProvider` renders a
  `TooltipProvider` and `SidebarMenuButton` imports `Tooltip`, although the app passes no `tooltip` and the label
  shows only on a collapsed desk sidebar; sonner (9.8 KB) because the panel's layout mounts `Toaster`, although a
  toast is a rare event; zod core (13.8 KB chunk) on the sign-in, offline and not-found screens only because
  `@softure-ai/security/csp-client` imports `config` from zod to set one flag.
- theme-notion 0.68.2 fixed the same class of cost for the theme's entry (#2123) and left these as candidates.
- `foundation/ui/src/ui/index.ts` re-exports 30 `"use client"` modules with a star, the shape #2123 removed from the
  theme; no adopting screen measured a loss yet, the guard comes before one does.

## Constraints
- No visible or behavioural change for an app that changes nothing: `Toaster`, `toast`, `Tooltip`, the sidebar's
  `tooltip` prop and `CspCompat` keep their names and types.
- A toast asked before the stack loaded is shown, in order. A label asked on a collapsed sidebar shows.
- Releases: theme-notion 0.69.0, security 0.2.20, ui 0.3.20.

## Notes
- `research` skipped: the measurement and the reading of the three modules are in the adopting app's change
  (`docs/performance/opt-8.md` there) and summarised under Context.
- `frame` skipped: the candidates were framed and sized by the earlier measurement (#2123's follow-ups).
