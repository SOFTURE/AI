---
change_id: theme-notion-board-1607
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master e5d651b).

- Phase 1 (53d96c1): `Board` keeps a preview of the columns during a drag and moves the card across columns in
  `onDragOver`, so the dashed slot shows in the target column while a `DragOverlay` copy follows the pointer; the drop
  computes the move from the preview and calls `onMove` only when the column or index changed. Refusal lives in one
  place (`isAccepting`): it disables the droppables of a refusing column and its cards, and the keyboard getter skips
  it; the origin column always takes the card back. The keyboard model reads the preview, not the layout, which the
  happy-dom tests and the Chromium check both confirm (Right skips a refusing column, an empty column takes the card at
  index 0). The `onDragOver` loop guard (`movedToNewColumn`, reset on the next frame) is in place. `SortableList` is
  unchanged in behaviour: its contexts and helpers moved to `src/lib/` and its 1608-test package suite still passes.
- Checked: a keyboard drag started from the overlay's rect hit the wrong card; the drag now starts on the card itself
  (covered by the announcement and move tests).
- Known limits, documented: `renderCard` renders twice while a card is lifted (the slot and the overlay), so an app
  avoids ids inside a card; the board does not reorder columns.
- Phase 2: the artifact (v121-122) builds the part from the same source and keeps the Sortable family on one context.
- Gates: `npx vitest run themes/theme-notion` 79 files, 1608 passed; repository tests pass; `npm run typecheck`,
  ESLint (zero warnings), `npm run lint:language`, `npm run build` pass; 252 visual tests pass with the regenerated
  `gallery.png` baselines.
