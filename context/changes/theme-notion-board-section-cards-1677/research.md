# Research: theme-notion-board-section-cards-1677

## Current state

- `src/notion/Board.tsx` works on lists: a flat column is one list, a sectioned column one list per section, keyed by
  `readBoardListKey(column, section)`. One `DndContext` holds every card sortable, one droppable per list
  (`<ctx>:list:<key>`) and one per section header (`<ctx>:header:<key>`).
- The custom collision detection returns the keyboard target when there are no pointer coordinates, `[]` over a
  refusing column, else `pointerWithin` / `rectIntersection` and the closest card of the list under the pointer.
- The keyboard `coordinateGetter` walks the board's own order and stores the target in `keyboardTarget`.
- Sensors: mouse (hold, or distance in `handle` mode), touch (hold), keyboard; dnd-kit 6.3.1 has no per-activator
  constraint, so a section handle shares the board's sensors.
- `SortableHandle` reads the binding from `SortableItemContext`; wrapping the section header in a provider with the
  section's `useSortable` binding gives the handle its drag props without a new component.

## Findings

- A section drag can live in the same `DndContext`: tag `useSortable` data with `kind: "section"`, and let the
  collision detection filter the droppables by the active kind (cards see lists, headers and cards; sections see
  section sortables and one sections-container droppable per sectioned column).
- Same-column reorder can rely on `verticalListSortingStrategy` transforms of a per-column `SortableContext` of
  section sortables; a move to another column changes a preview of section keys per column (`sectionPreview`), like
  the card preview, so the section renders in its new column during the drag.
- The section keeps its list key during the drag, so the card order and the open state are untouched; on the drop
  the open state is carried to the key the section has in its new column.
- A flat column holds no sections: making it take a section would have to turn its cards into sections, which the
  board cannot decide for the app. Such a column refuses sections (fades) in this change.
- The lifted section's own node stays as the dashed slot (`data-dragging`, children invisible), the `DragOverlay`
  draws a static copy (header and cards rendered without sortables).

## Options

1. Separate `DndContext` per section layer: nested contexts break cards that cross into the section layer; rejected.
2. One context, kind-filtered collision (chosen): shares sensors, announcements and refusing fade.
