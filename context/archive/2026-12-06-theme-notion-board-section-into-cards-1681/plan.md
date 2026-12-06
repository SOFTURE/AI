# Plan: theme-notion-board-section-into-cards-1681

## Approach

1. Types: `BoardColumnBase.takesSections?: boolean` (a column of cards that takes sections); `acceptsSection` on a
   column of cards also opts in and narrows. `BoardSectionMove` comment: `toIndex` counts cards in a column of cards.
2. `applyBoardSectionMove`: a target with `items` and no `sections` gets the section's `items` spliced in at the
   clamped `toIndex`; the section leaves its column. `BoardSectionColumn` gains `items?`, its section type `items?`.
3. Board: `isTakingSections(column)`; `isAcceptingSection` covers it; the column's section area and its card
   droppables are enabled while a section it takes is lifted; the section collision path picks the closest card in a
   card column; `handleSectionDragOver` resolves the target column from a section, an area or a card, and for a card
   column sets a `sectionSlot` (column, index) and resets the section preview to the start order; keyboard targets
   (left/right/up/down) handle a card column; the drop uses the slot; announcements count places there.
4. `BoardListView` renders the dashed `board-section-slot` item at the slot's index (no empty text meanwhile).
5. Tests first (red): keyboard into the queue and along it, stateful drop with `applyBoardSectionMove`, pointer drop,
   empty queue, refusing (`acceptsSection` no, no opt-in), back to a sectioned column, the helper.
6. README, CHANGELOG `## Unreleased`.

## Decisions (auto)

- Opt-in by `takesSections: true` or by `acceptsSection` on the column of cards, both as the issue names them; a
  sectioned column keeps needing `sectionsMovable` (unchanged).
- One slot at the place (the issue allows it), not the section's full height: the copy under the pointer shows the
  section's size, and the slot keeps the card list readable.
- The section stays in its own column while over a card column (no preview removal): its dashed node is the origin,
  as for a card over a refusing column; the slot shows where it lands.
- Announcements over a card column count places: position = slot index + 1, total = cards + 1.

## Phases

1. Red tests.
2. Types, helper, board behaviour, slot.
3. Docs, CHANGELOG.

## Acceptance

- `npx vitest run themes/theme-notion` green, package branch coverage >= 90 %.
- `npm run typecheck`, `npm run lint`, `npm run build -w @softure-ai/theme-notion` green.
- Existing Board tests pass; boards without the opt-in unchanged.
- Real Chromium render check on the design-system artifact page (pointer and keyboard into a card column).

## Progress

- [x] Phase 1 (red): 9 new Board tests (keyboard into the queue and along it, app-applied drop, empty queue, passing a
      sectioned column on the way, back to a sectioned column, `acceptsSection` opt-in and narrowing, mouse drop, card
      drags unchanged) and the `applyBoardSectionMove` case; 7 failed before the change. Commit `0136616` (record).
- [x] Phases 2-3: `takesSections`, `isTakingSections`, section slot, collision over card columns, keyboard targets,
      drop, `BoardListView` slot, `applyBoardSectionMove` into cards, README and CHANGELOG `## Unreleased`. Commit
      `140dbdf`. `npm run test:coverage` (theme-notion) 1752 of 1752, branches 91.3 % (gate 90 %); `npm run typecheck`,
      ESLint, `npm run build` green.
- [x] Real Chromium check (artifact build of the Board module, preview with a `takesSections` queue): keyboard right
      twice reaches the queue with the slot before its card, down moves it after, Space drops (`f, a, b`). The mouse
      first placed the slot by the section's tall rect (one card too low); fixed to follow the pointer (`1bdd18c`), then
      the mouse lands the slot above and below the queue's card as aimed, drops apply, no console errors.
