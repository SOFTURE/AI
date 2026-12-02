---
change_id: theme-notion-board-1607
---

# Research

## Facts

- `themes/theme-notion/src/notion/Sortable.tsx`: `SortableList` wraps one `DndContext` + one `SortableContext`
  (`verticalListSortingStrategy`, `closestCenter`, a vertical-axis modifier); sensors `MouseSensor` / `TouchSensor`
  with a hold (`holdDelay` 500 ms, `tolerance` 8 px) and `KeyboardSensor` with `sortableKeyboardCoordinates`.
  `SortableItem` reads two private contexts (list: `dragBy`, `disabled`; row binding: attributes, listeners,
  activator ref), which `SortableHandle` and `SortableActivator` read too.
- `tests/repo/themes.test.ts`: a module that creates a context must carry `"use client"`, and a client module exports
  only components and hooks (helpers and constants go to a plain module).
- dnd-kit 6: several `SortableContext`s share one `DndContext`; a card that crosses lists is moved in a local copy of
  the columns in `onDragOver` (the "multiple containers" pattern), an empty list needs its own `useDroppable`, and a
  collision detection that falls back from a column to its closest card keeps the drop index right. The pattern
  guards against an `onDragOver` loop right after a cross-list move (`recentlyMovedToNewContainer`).
- `sortableKeyboardCoordinates` picks the next droppable by geometry (`closestCorners` in the arrow's direction): with
  column droppables in play it can land on a column instead of a card and skips nothing a refusing column holds. A
  coordinate getter that reads the board's own model (up/down inside the column, left/right to the next accepting
  column at the same index, clamped) is deterministic and testable without layout.
- `SortableList` copy lives in `messages.sortable` (instructions, pickedUp, moved, dropped, cancelled, handle) with
  `{item}`, `{position}`, `{total}` placeholders.
- Tokens: cards in the theme use `bg-card`, `border-border`, `rounded-md`, `text-ui`; a lifted row uses
  `accent-strong` + `shadow-menu`.

## Options

1. A cross-list mode on `SortableList` (`groups` of lists sharing a context): every list would need the board's
   model; the single-list API gets heavier for everyone.
2. A data-driven `Board` (`columns` of ids, `renderCard(id, column)`): the part owns the live preview of the move and
   renders the cards in it, so the card visibly lands in the target column during the drag.
3. A composable `Board` + `BoardColumn` + `BoardCard` with app-rendered children: the app's children cannot follow a
   card into another column during the drag without the app re-rendering from the drag state.

Recommendation: option 2, with cards rendered through the shared sortable row so `SortableHandle` and
`SortableActivator` work as in a list.
