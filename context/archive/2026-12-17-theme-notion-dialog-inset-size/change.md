---
change_id: theme-notion-dialog-inset-size
title: "theme-notion: DialogContent gets a size with a fifth of the window free on a desktop (issue #1822)"
status: archived
roadmap_item: null
issue: 1822
branch: claude/project-thread-ozqzyl
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
An adopting app opens a long edit form as `DialogContent size="full"` on a phone. On a desktop it wants the same form
as a popup with a fifth of the window free on every side (60% of its width and height), the form scrolling inside
between a sticky header and footer. The theme has `lg` (a quarter free from `lg`) and `full`, nothing between, so the
app adds `lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto lg:rounded-xl` on top of `size="full"`. Issue #1822.

## Context
`DialogContent` sizes today: `sm`, `default`, `wide`, `lg`, `form`, `full` (0.61.0, #1758). `full` is a column that
scrolls inside, with safe-area borders and the footer pushed to the bottom.

## Scope
- `DialogContent size="inset"`: exactly `full` below `lg`; from `lg` a popup with 20% of the window free on every side,
  rounded, keeping `full`'s column, scrolling, safe-area borders and bottom footer.
- Unit tests (red first), a gallery case and its baselines, the upstream deltas, the parity fixture, README,
  CHANGELOG, a minor release, the "NOTION · Design System" artifact.
- Out of scope: the adopting app; `AlertDialog`, `Sheet`.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the problem, the target and the exact class set.

## Done
`DialogContent size="inset"` is `full` below `lg` (the whole window, a column that scrolls inside, safe-area borders,
the footer at the bottom) and from `lg` a rounded popup with a fifth of the window free on every side
(`lg:inset-[20%]`, 60% x 60%). Unit tests (red first), the `Dialog[size=inset]` gallery case and its 4 baselines,
upstream deltas, parity fixture, README, CHANGELOG, version 0.64.0, the Design System artifact (DialogInset card). An
adopting app replaces `size="full"` plus `lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto lg:rounded-xl` with
`size="inset"`.
