---
change_id: theme-notion-board-section-cards-1677
title: "theme-notion: Board sections drawn as cards and dragged as a whole (issue #1677)"
status: archived
roadmap_item: null
issue: 1677
branch: claude/project-thread-annkj2
created: 2026-12-06
updated: 2026-12-06
archived_at: 2026-12-06
---

## Intent

A Kanban board whose sections are the units of planning can use `Board` as it is: a section can be drawn as a card
(a bordered surface around its header and cards), and a whole section moves to another place in its column or to
another column in one drag, by pointer, touch or keyboard, next to the per-card drag. Issue #1677 (`enhancement`,
`pkg: theme-notion`).

## Context

theme-notion 0.54.0: a section (#1631) is a fold header followed by loose cards; only cards move, `onMove` reports
single cards, and the header holds no drag handle.

## Scope

- `BoardSectionData.variant?: "plain" | "card"` and a board-level `sectionVariant` default; `"card"` draws the
  section as a bordered, rounded `bg-card` surface with its header and inset cards; folded, only the header.
- `BoardColumnData.sectionsMovable?: boolean` (a sectioned column whose sections move and which takes sections),
  `acceptsSection?(id, fromColumn)`, `Board.onMoveSection?(move: BoardSectionMove)` with
  `{ id, fromColumn, toColumn, fromIndex, toIndex }` (indexes among the column's sections).
- A drag handle in a movable section's header (`SortableHandle` look, label from `getSectionLabel` and the
  `sectionHandle` message), pointer by the handle, long press on touch, keyboard Space/Enter, up/down among sections,
  left/right to the next column that takes the section; refusing columns fade as for cards; a dashed slot where it
  lands and a copy that follows the pointer; announcements for picked up, moved, dropped, cancelled.
- `applyBoardSectionMove(columns, move)` next to `applyBoardColumnsMove`.
- Card drags inside sections keep working unchanged; tests for the keyboard path, the refusing column and the
  announcements.

## Constraints

- A board without `sectionVariant` / movable sections renders exactly as before (slot fixture unchanged).
- No release in this change unless it merges after #1676 (the coordinator's order: the last theme-notion change to
  merge releases).

## Notes

- frame skipped: the issue names the gap, the API and the acceptance; no product question.
- Archived 2026-12-06: Board sections can be cards and move as a whole by pointer, touch and keyboard, with `onMoveSection` and `applyBoardSectionMove`.

## Done

- `BoardSectionData.variant` / `Board.sectionVariant` (`"card"`: bordered `bg-card` surface, inset cards).
- `sectionsMovable`, `acceptsSection`, `onMoveSection`, a section handle (`sectionHandleLabel`, `sectionInstructions`),
  section announcements, dashed slot and overlay copy; `applyBoardSectionMove`. Release: `@softure-ai/theme-notion`
  (CHANGELOG `## Unreleased`).
