---
change_id: theme-notion-board-sections-1631
title: "theme-notion: Board columns with foldable sections, a header slot and an equal-width layout (issue #1631)"
status: archived
roadmap_item: null
issue: 1631
branch: claude/project-thread-pk1z16
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent
`Board` serves a Kanban board that groups its cards under a parent inside a column: a column takes foldable
sections (a header node, the section's cards, folded or open), a control at the top of a column, and an equal-width
layout that fills the row from `xl` without a sideways scroller. Issue #1631 (`enhancement`, `pkg: theme-notion`).

## Context
theme-notion 0.49.0: `BoardColumnData.items` is one flat list per column; `renderColumnFooter` is the only column
slot; layouts are `scroll` and `stack` with `w-72` columns. An adopting app's planning board keeps its own column
layout and a "Move to..." menu until these exist.

## Scope
- `BoardColumnData.sections` (instead of `items`): `{ id, label, header, items, isOpenInitially? }`, each drawn as a
  fold with its cards inside; a folded section's cards take no drop and the keyboard skips them; a drop on a section
  header lands at the section's end; `onMove` reports `fromSection` / `toSection` with indexes inside the section; the
  column count is the number of cards.
- `renderColumnHeader(columnId)`: content at the top of a column, under its heading.
- `layout="fill"`: columns share the row equally from `xl`, no inner scroller; stacked below.
- `hidden` on a column, and columns hidden by CSS: not rendered or not shown, skipped by the keyboard.
- `applyBoardColumnsMove(columns, move)`: the columns after a move, sections included.
- Announcements across sections, tests, gallery case, class fixture, visual baselines, README, CHANGELOG `Unreleased`,
  the "NOTION · Design System" artifact.
- Out of scope: tabs for one column at a time below `xl` (the app's own), per-section `accepts`.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the API it wants.
- Archived 2026-12-03: `Board` takes sections, a column header slot, the fill layout and hidden columns, with
  `applyBoardColumnsMove`, tests, gallery case, README, CHANGELOG and the Design System artifact (v134-135).

## Done
`Board` sections: a column takes `sections` (`{ id, label, header, items, isOpenInitially? }`) instead of `items`,
each a fold (chevron button with `aria-expanded`, then the app's header) over its cards, folded by default; a folded
section's cards take no drop and the keyboard skips them; a drop on a section header lands at its end; the column
count is its cards; `onMove` carries `fromSection` / `toSection`; `applyBoardColumnsMove` applies a move to the
columns; the `...InSection` announcements name the section. `renderColumnHeader(columnId)`, `layout="fill"` (equal
columns from `xl`, no scroller) and `hidden` columns (plus columns hidden by CSS) skipped by the keyboard. Tests,
gallery case, fixture, visual baselines, README, CHANGELOG `Unreleased`, the Design System artifact (v134-135).
