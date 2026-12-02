# Plan: theme-notion-board-1607

## Approach
- Move the private row contexts and the pure helpers out of `Sortable.tsx`: `sortable-context.ts` (`"use client"`,
  the list and row contexts) and `sortable-helpers.ts` (plain: `fillAnnouncement`, `splitListeners`, `assignRef`), so
  `Board.tsx` renders its cards through the same row binding. `SortableList` behaviour stays the same.
- `src/notion/Board.tsx`:
  - `Board` props: `label`, `columns: readonly BoardColumnData[]` (`id`, `label`, `items`, optional `accepts(id,
    fromColumn)`, `disabled`), `onMove(move)`, `renderCard(id, columnId)`, optional `renderColumnFooter(columnId)`,
    `emptyText`, `dragBy`, `holdDelay`, `tolerance`, `instructions`, `announcements`, `getItemLabel`, `disabled`,
    `layout` (`scroll` | `stack`), `onDragStart`, `onDragEnd(id, move | null)`, `onDragCancel`, `cardClassName`,
    `columnClassName`, and the root `div` props.
  - One `DndContext`; each column a labelled `ul` in its own `SortableContext` plus a `useDroppable` for the empty
    column; a card is an `li` with `useSortable` (`data-slot="board-card"`) carrying the shared row binding.
  - During a drag the board keeps a preview copy of the columns: `onDragOver` moves the card into another accepting
    column (above or below the card under the pointer, or at the end of the column); `onDragEnd` applies the
    in-column move and calls `onMove` when the column or the index changed; a cancel drops the preview.
  - Refusal: while a card is lifted, a column that does not accept it (its `accepts` says no, or it is `disabled`)
    takes no drop (its droppables are disabled) and the keyboard skips it; the origin column always takes the card
    back. A `disabled` column's cards do not lift.
  - Keyboard: a coordinate getter over the preview model (up/down inside the column, left/right to the next accepting
    column at the same index clamped to its length); the collision detection follows the keyboard target, and for the
    pointer uses `pointerWithin` then `rectIntersection`, narrowing a column hit to its closest card.
  - Announcements with `{item}`, `{column}`, `{position}`, `{total}` from `messages.board`.
  - Layout: `scroll` (default) lays the columns in a row inside the board's own horizontal scroller, so the page never
    scrolls sideways; `stack` stacks them below `md`. Columns: `bg-muted`-free neutral surface, heading `text-ui
    font-medium` with a count; cards `rounded-md border bg-card` floating on `accent-strong` + `shadow-menu` while
    lifted. Tokens only.

## Phases
### Phase 1: Board (TDD)
- Tests first (red) in `tests/notion/Board.test.tsx`: renders columns with headings, counts and labelled lists;
  empty text; keyboard pick-up, move down inside a column, move right into another column (index clamped), drop
  calls `onMove` with the right move; a refusing column is skipped by the keyboard and by `onMove`; a `disabled`
  column's cards do not lift; the board `disabled`; cancel calls no move; announcements name the column; `dragBy`
  handle works through `SortableHandle`; `onDragStart`/`onDragEnd`/`onDragCancel`.
- Code, export, messages, gallery case, class fixture, README, CHANGELOG `## Unreleased`, visual baselines; a
  Chromium check of mouse and keyboard moves on the gallery page.
- Done when: `npx vitest run themes/theme-notion` and the repo tests pass; typecheck, lint and build pass.

### Phase 2: Design System artifact
- Add `Board` to the artifact bundle (its own IIFE module), its css, types and a card; publish.

## Decisions (auto)
- Data-driven `Board` with `renderCard` (research option 2): the card moves into the target column during the drag.
- `accepts` is asked only for a move to another column; reordering inside a column is always allowed unless the
  column is `disabled`.
- Columns stack only on request (`layout="stack"`); the default keeps a row with its own scroller.
- Released as a minor: new exports, `SortableList` unchanged.

## Progress
- [x] Phase 1: Board (TDD) (53d96c1; red first: `npx vitest run themes/theme-notion/tests/notion/Board.test.tsx` failed with no `Board` export; then 3 of 20 failed until a keyboard drag started on the card itself instead of the overlay; after: `npx vitest run themes/theme-notion` 79 files, 1608 tests passed; the inventory test moved the shared row context and helpers to `src/lib/` (every value of `src/notion/*` is a package export) and the row classes stayed in `Sortable.tsx` (the theme css scans only `ui/` and `notion/`); `notion-slots.json` by `UPDATE_FIXTURES=1`; `gallery.png` baselines regenerated in Chromium 1243, 252 visual tests passed with axe clean; Chromium check of the gallery case: a mouse hold and drag from Backlog onto Next moves the card into Next during the drag with the overlay on `accent-strong` and Ordered fading as `data-refusing`, over Ordered no card lands, no console error, light and dark; keyboard Space, Down, Right, Right (skips the refusing Ordered), Down, Left, Space announces each column and position; `layout="stack"` at 390 px has no sideways page scroll; `npm run typecheck`, ESLint, the language gate and `npm run build` pass)
- [x] CI follow-up: `theme-notion coverage` failed at 89.28% branches (threshold 90); `Board` folds its fallbacks into `readItems`, `readColumnLabel` and `readOriginPlace`, and four tests cover the mouse path (a move across columns, an empty column, a release over nothing) and keyboard edges; `npm run test:coverage` then 1612 passed, 91.51% branches
- [x] Phase 2: Design System artifact (version 121-122: a `Board` IIFE built with esbuild from `Board.tsx`, `board-move.ts` and `Sortable.tsx`, react and react-dom from `window.React` / `window.ReactDOM`, appended to `bundle.js`; it sets `window.NotionDS` to a copy of the namespace with `Board`, `applyBoardMove` and the Sortable family of the same build, since the earlier exports are read-only getters and a handle in a card needs the shared row context; header `{"name":"Board"}`; 9 rules appended to `bundle.css` as a trailing `@layer utilities{}` (diffed with postcss against `visual/.gallery/gallery.css`); types in `index.d.ts`; a new Board card and a note on the SortableList card; `lastChange` in the index; checked in Chromium with no console error: a mouse hold drags a card from the first column into the second during the drag with the third (refusing) column faded, keyboard Space, Right, Right (skipping the refusing column), Space drops in the second column with the Polish announcement, and the SortableList card still reorders by its handle)
