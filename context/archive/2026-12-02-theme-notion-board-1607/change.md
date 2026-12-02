---
change_id: theme-notion-board-1607
title: "theme-notion: a Board (Kanban) part whose cards move between columns (issue #1607)"
status: archived
roadmap_item: null
issue: 1607
branch: claude/project-thread-it5a86
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
theme-notion ships `Board`: columns with a heading and a count whose cards are dragged inside a column and from one
column to another, by touch (hold), mouse and keyboard, with screen-reader announcements naming the target column,
`onMove({ id, fromColumn, toColumn, fromIndex, toIndex })`, and columns that refuse a drop (`accepts(id, fromColumn)`)
or stay read-only, so an app builds a Kanban view without wiring dnd-kit itself. Issue #1607 (`enhancement`,
`pkg: theme-notion`).

## Context
theme-notion 0.45.0 has `SortableList` / `SortableItem` (one list; `group` keeps a drag inside its own group), built on
`@dnd-kit/core` 6 and `@dnd-kit/sortable` 10. A board needs several sortable lists in one drag context, a card that
changes list during the drag, and keyboard moves across lists.

## Scope
- New `src/notion/Board.tsx` (`Board`) exported from the package root, with English defaults for its copy in
  `messages/en.ts`; the row context shared with `SortableList`, so `SortableHandle` and `SortableActivator` work on a
  card.
- Unit tests, the gallery case, the class fixture, the visual baselines, README, CHANGELOG `Unreleased`, the
  "NOTION · Design System" artifact.
- Out of scope: column reordering, virtualised columns, persistence; the order stays with the app.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the part it wants.
- Archived 2026-12-02: `Board` and `applyBoardMove` ship in theme-notion with tests, gallery, README and the Design
  System artifact (v121-122).

## Done
`Board`: a Kanban board whose cards move inside a column and between columns by a touch hold, a mouse or the keyboard
(up and down inside the column, left and right to the next column that takes the card), shown in the target column
during the drag, with `onMove({ id, fromColumn, toColumn, fromIndex, toIndex })`, `applyBoardMove`, per-column
`accepts` and `disabled`, announcements naming the column, `layout="scroll"` (own scroller) or `"stack"` (stacked
below `md`), and `SortableHandle` / `SortableActivator` working inside a card. Tests, gallery case, fixture, visual
baselines, README, CHANGELOG `Unreleased`, the Design System artifact (v121-122). An app drops its own dnd-kit wiring or
"Move to…" menu for a board.
