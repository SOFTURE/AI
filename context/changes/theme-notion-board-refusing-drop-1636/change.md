---
change_id: theme-notion-board-refusing-drop-1636
title: "theme-notion: a Board drop released over a refusing column is cancelled (issue #1636)"
status: open
roadmap_item: null
issue: 1636
branch: claude/project-thread-o8klol
created: 2026-12-03
updated: 2026-12-03
---

## Intent
A card dropped on a `Board` column that refuses it (read-only, or `accepts` says no; the column is faded with
`data-refusing`) changes nothing: the drop is cancelled, the card goes back to where it started, `onMove` does not
fire and the `cancelled` announcement is read. Issue #1636 (bug, `pkg: theme-notion`).

## Context
theme-notion 0.50.0: a refusing column's droppables are disabled, so nothing collides under the pointer there and the
collision detection keeps the last target it saw (`lastOverId`). A card that passed another card of its own column on
the way lands at that card's place when it is released over the refusing column.

## Scope
- The collision detection reports no target while the pointer is inside the box of a shown column that refuses the
  lifted card; the drop there is cancelled as a drop over nothing.
- The "last target" fallback stays for the gap between cards and columns that take the card.
- Tests (red first), CHANGELOG `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: the keyboard (it never targets a refusing column), the column's look while refusing.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the cause and the wanted behaviour.
