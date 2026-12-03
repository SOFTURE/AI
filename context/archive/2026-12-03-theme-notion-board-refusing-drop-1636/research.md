# Research: theme-notion-board-refusing-drop-1636

## Current state
- `src/notion/Board.tsx` `collisionDetection`: `pointerWithin`, then `rectIntersection`; a hit sets `lastOverId`;
  with no hit it returns `lastOverId` (kept for the moment right after a card changed list, when the layout moves
  under the pointer, and for gaps between cards).
- A refusing column's lists, section headers and cards are `useDroppable` / `useSortable` with the droppable
  disabled, so `pointerWithin` finds nothing there and the stale `lastOverId` (a card of the origin column) is the
  `over` of the drag end. `getMove` accepts it, because the origin column always takes its own card.
- The board already keeps each column's element (`columnNodes`) for the keyboard walk, and `isAccepting(column,
  drag)` tells whether a column takes the lifted card. The collision detection is a stable `useCallback`, so it reads
  render state through refs (`orderRef`, `originRef`).
- `handleDragEnd` with `over === null` already cancels: no move, origin place, `cancelled` announcement,
  `onDragEnd(id, null)`.

## Findings
- Reproduced with a test: lift `b`, pass over `a`, release over a `disabled` (or refusing `accepts`) column:
  `onMove` fires with `toIndex: 0`.
- Checking the pointer against the refusing columns' boxes before the hit test, and returning no collision there,
  makes dnd-kit's `over` null, which takes the existing cancel path. `rectIntersection` could otherwise also hit a
  neighbouring accepting card from inside the refusing column.

## Options
1. In `collisionDetection`, return `[]` while the pointer is inside a shown column that refuses the card
   (recommended: one check, the drop path stays as it is).
2. In `handleDragEnd`, read the pointer position and cancel there: dnd-kit's end event carries no pointer
   coordinates, and the preview would keep showing a target meanwhile.

## Recommendation
Option 1.
