---
change_id: theme-notion-board-section-into-cards-1681
title: "theme-notion: Board takes a whole section into a column of cards (issue #1681)"
status: archived
roadmap_item: null
issue: 1681
branch: claude/project-thread-x1p97s
created: 2026-12-06
updated: 2026-12-06
archived_at: 2026-12-06
---

## Intent

An app whose board keeps one column as an ordered list of cards (a queue ordered card by card across parents) and the
other columns as parent sections can drag a whole section from a sectioned column into a place in that list: its
cards land there as cards. Issue #1681 (`pkg: theme-notion`), follow-up of #1677 (PR #1678, theme-notion 0.55.0).

## Context

theme-notion 0.55.0: a section moves only between columns that hold movable sections; a column of cards (`items`)
refuses every section (fades, cancels the drop), and `applyBoardSectionMove` returns the columns unchanged for a
column of cards as the target.

## Scope

- A column of cards can take sections: `takesSections: true` on it, or an `acceptsSection(id, fromColumn)` on it
  (which also narrows); the board needs `onMoveSection`. A section dropped there calls `onMoveSection({ id,
  fromColumn, toColumn, fromIndex, toIndex })` with `toIndex` counted among that column's cards (where the section's
  cards would start). Every other column of cards keeps refusing with the same fade.
- While a section is over such a column, one dashed slot shows between the cards where it would land; the keyboard's
  left and right reach the column at the same place or its end, up and down move the slot among its places; the
  announcements count the column's places (cards plus the slot).
- `applyBoardSectionMove(columns, move)`: for a column of cards as the target, inserts the section's cards into its
  `items` at `toIndex` and removes the section from its column.
- Card drags and section moves between sectioned columns unchanged; tests for pointer, keyboard and announcements.

## Constraints

- A board whose card columns do not opt in renders and behaves exactly as before.
- Release theme-notion after the merge (the coordinator's brief).

## Notes

- frame skipped: the issue names the gap, the API and the acceptance; no product question.
- Archived 2026-12-06: a column of cards with `takesSections` takes a whole section as its cards, by pointer and keyboard, with a slot preview and `applyBoardSectionMove` support.

## Done

- `takesSections` (or `acceptsSection`) on a column of cards; the `board-section-slot` preview, keyboard places,
  `onMoveSection` with `toIndex` among cards; `applyBoardSectionMove` into a column of cards. Release:
  `@softure-ai/theme-notion` (CHANGELOG `## Unreleased`).
