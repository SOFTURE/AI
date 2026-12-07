---
change_id: theme-notion-copy-button-failed-1688
title: "theme-notion: CopyButton says when the clipboard refuses, icon-only form, toast from the theme (issue #1688)"
status: archived
roadmap_item: null
issue: 1688
branch: claude/project-thread-8qll12
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent
A reader who taps `CopyButton` always learns whether the value reached the clipboard, and an adopting app can confirm
a copy with a short page-level toast from the design system. Issue #1688 (`enhancement`, `pkg: theme-notion`).

## Context
0.56.0's `CopyButton` shows a tick and `copiedLabel` after a successful write, but a refused write (denied permission,
lost focus, a page outside a secure context) changes nothing visible and announces nothing. `@softure-ai/ui`'s
`CopyButton` already reports `onCopy("copied" | "failed")`, has a failed label and an icon-only form. The theme ships a
styled `Toaster` (sonner) but not the `toast` function, so an app has to install `sonner` itself and hope it resolves
to the same copy as the theme's, or its toasts never reach the theme's stack.

## Scope
- `CopyButton`: `onCopy(outcome)` (`"copied" | "failed"`), `failedLabel` (English default "Copy failed") shown with a
  crossed copy icon for two seconds and announced politely, `data-copy-state`; `onCopied` stays.
- `CopyButton isIconOnly`: only the icon is visible; the current label is the button's accessible name (visually
  hidden text), default size `icon`.
- The theme re-exports sonner's `toast` next to `Toaster`, so an app's toasts land in the theme's stack.
- Tests, README, CHANGELOG, artifact NOTION · Design System, minor release of theme-notion.
- Out of scope: a hand-copy fallback field like `@softure-ai/ui`'s (the theme's README already keeps the value visible
  beside the button); a new toast component (the themed `Toaster` exists).

## Notes
- frame skipped: the issue names the gap, where it was seen and the three asks.
- Archived 2026-12-07: `CopyButton` shows and announces "Copy failed", reports `onCopy(outcome)`, has an icon-only
  form, and the theme exports `toast`, with tests, README and CHANGELOG.

## Done
`@softure-ai/theme-notion`'s `CopyButton` tells the reader when the clipboard refused the value (a crossed icon and
"Copy failed", announced politely), reports every press's outcome to the app, has an icon-only form for tight rows,
and the theme exports `toast`, so an app confirms a copy with a themed toast without installing `sonner` itself.
