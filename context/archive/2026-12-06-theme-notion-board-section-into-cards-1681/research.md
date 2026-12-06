# Research: theme-notion-board-section-into-cards-1681

## Current state

- `src/notion/Board.tsx` (0.55.0): a section drag shares the card `DndContext`; its collision detection keeps only
  section sortables (`<ctx>:section:<key>`) and one section area per column (`<ctx>:sections:<column>`, the whole
  `board-column` node). The area droppable is disabled for a column without `sections`.
- `isAcceptingSection` returns false for any column that is not `isMovingSections` (which requires `sections`), so a
  column of cards fades (`data-refusing`) and the pointer over it cancels the drop (`isOverRefusingColumn`).
- During a section drag every card droppable is disabled (`shared.isAccepting = isAccepting && !isSectionDragging`),
  and dnd-kit hands the collision detection only enabled droppables, so card rects are not available then.
- `handleSectionDragOver` moves the section's key in `sectionPreview` to the column under it; the lifted section's
  own node renders in that column as the dashed slot.
- `applyBoardSectionMove` returns the columns unchanged when the target holds no `sections`.

## Findings

- A column of cards cannot hold the section's node: its list renders cards, not sections. Showing the landing place
  needs a placeholder inside that list (`board-section-slot`), at an index among the cards; the section stays in its
  own column meanwhile (its node remains the dashed origin, the copy follows the pointer).
- Enabling the card droppables of a column that takes the lifted section lets the section collision path pick the
  closest card (as it picks the closest section) and lets the keyboard read the cards' rects; the card path is not
  involved, since a section drag filters by kind first.
- The place is an index among the column's cards: over a card, before it or after it by the half-height test already
  used for sections; over the column area with no card hit (an empty column), its end.
- Keyboard: from a sectioned column, left/right to a taking card column lands at `min(position, cards)`; inside it,
  up/down step the slot among `0..cards`; left/right leave it as from any column.

## Options

1. Turn the card column into a sectioned column for the drag: loses the per-card order and breaks the empty-queue
   first drop (the issue rules it out).
2. A slot placeholder in the card list and an index among cards (chosen).
