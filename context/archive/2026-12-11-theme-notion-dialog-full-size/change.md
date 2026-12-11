---
change_id: theme-notion-dialog-full-size
title: "theme-notion: DialogContent gets a full-screen size (issue #1758)"
status: archived
roadmap_item: null
issue: 1758
branch: claude/project-thread-1q5ybc
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
An adopting app opens a long edit form (about fifteen fields) from several places of a screen as one popup that covers
the whole window, on a phone and on a desktop. The theme gives that as `DialogContent size="full"`, so the app drops
its class override. Issue #1758 (`enhancement`, `pkg: theme-notion`).

## Context
`DialogContent` sizes today: `sm`, `default`, `wide`, `lg`, `form`. `lg` leaves a 16 px frame on a phone and takes half
the window on a desktop; none covers the window. The app overrides `DialogContent`'s classes to get there.

## Scope
- `DialogContent size="full"`: the whole window (`top-0 left-0`, full width, `h-dvh`), no translate, no rounded
  corners, scrolling inside with the content at the top, the safe-area insets kept clear on a phone, the sticky
  `DialogHeader` and `DialogFooter` and the close button working as for `lg`.
- Unit tests (red first), a gallery case and its baselines, the upstream deltas, the parity fixture, README,
  CHANGELOG, a minor release, the "NOTION · Design System" artifact.
- Out of scope: the adopting app; `AlertDialog`, `Sheet`.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the problem, the target and a proposal.

## Done
`DialogContent size="full"` covers the whole window on a phone and on a desktop: `top-0 left-0 w-full h-dvh`, no
translate, no rounded corners, a column at the top that scrolls inside, the footer at the window's bottom when the
content is short, and transparent borders as wide as the safe-area insets so the sticky header, footer and close button
keep their offsets. Unit tests (red first), the `Dialog[size=full]` gallery case and its 4 baselines, upstream deltas,
parity fixture, README, CHANGELOG, version 0.61.0, the Design System artifact (DialogFull card). An adopting app drops
its full-screen class override on `DialogContent` for `size="full"`.
