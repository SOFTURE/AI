# Research: theme-notion-board-sections-1631

## Current state
- `src/notion/Board.tsx` (0.49.0) keeps a preview order `Record<columnId, ids[]>` during a drag; each column is one
  `SortableContext` whose `<ul>` is the column's droppable (`<prefix>column:<id>`). Cross-column moves happen in
  `onDragOver` (the card is moved into the target column's preview); same-column moves use the sortable strategy.
- The keyboard uses a custom `coordinateGetter`: up and down step to the neighbouring card of the column, left and
  right to the next accepting column, at the same index or its end (the column droppable).
- Collision: `pointerWithin`, then `rectIntersection`; over a column with cards, the closest card wins.
- Announcements: `pickedUp`, `moved`, `dropped`, `cancelled` with `{item}`, `{column}`, `{position}`, `{total}`.
- `FoldRow` is a native `<details>` with no client state: the board cannot know whether a section is open, which it
  needs to skip folded sections and to refuse drops on their cards.
- `applyBoardMove(order, move)` works on the flat record only.

## Findings
- Generalising the column to "lists" (a flat column is one list, a sectioned column one list per section) keeps the
  drag logic intact: preview order keyed by list, one `SortableContext` and droppable per list.
- A folded section renders no cards (its list is not mounted), so its cards take no drop and the keyboard never sees
  them. Its header stays a droppable of its own (`<prefix>header:<list>`), so a pointer drop on it lands at the end.
  Moving the lifted card into a folded section during the drag would unmount the active card; instead the header
  lights (`data-over`) and the drop alone moves it.
- The board must own the open state (`isOpenInitially` read once per section) to know which sections are folded; the
  fold is a `<button aria-expanded>` beside the app's header node, because the header may hold a link (no
  interactive content inside a `<summary>` or a button). A click on the header row outside a control toggles too.
- Announcements need the section's name as text: the header is a node, so a section carries a `label` string.
- Equal width from `xl`: `xl:flex-row` with `xl:flex-1 xl:basis-0 xl:min-w-0` columns; below `xl` the columns stack
  full width. A column hidden by CSS (`display: none`, e.g. the app's own tabs below `xl`) is detected with
  `getComputedStyle` at key time and skipped.

## Options
1. Lists inside the board, own fold header with board-owned open state (above).
2. Reuse `FoldRow` (`<details>`): no open state for the board, link-in-summary problem, active card unmounts on hover.

Recommendation: option 1.
