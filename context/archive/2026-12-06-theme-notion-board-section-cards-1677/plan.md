# Plan: theme-notion-board-section-cards-1677

## Approach

1. Types: `BoardSectionData.variant`, `BoardProps.sectionVariant`, `BoardColumnBase.sectionsMovable` and
   `acceptsSection`, `BoardProps.onMoveSection`, `getSectionLabel`, `BoardSectionMove` (in `board-move.ts`), section
   announcement texts (`sectionPickedUp`, `sectionMoved`, `sectionDropped`, `sectionCancelled`) and `sectionHandle`
   in `messages/en.ts`.
2. `applyBoardSectionMove(columns, move)` in `board-move.ts`: validates the source, inserts clamped, keeps untouched
   columns by identity.
3. Board: section sortables (`<ctx>:section:<key>`) in a `SortableContext` per sectioned column, a sections-container
   droppable (`<ctx>:sections:<column>`), kind-filtered collision detection, keyboard targets for sections,
   `sectionPreview` for cross-column moves, drop → `onMoveSection`, cancel, announcements, overlay copy, open state
   carried over.
4. Section card variant classes; plain sections render as before.
5. Tests: keyboard reorder and cross-column move, refusing column (`acceptsSection`, flat column, read-only), pointer
   drag by the handle, announcements (default and app texts), cancel, card drags in movable sections unchanged,
   variant classes, `applyBoardSectionMove`.
6. README/CHANGELOG `## Unreleased`, docs in the component comments.

## Decisions (auto)

- `sectionsMovable` on a column means both "its sections move" and "it takes sections"; `acceptsSection` narrows it.
  A flat column (no `sections`) refuses sections: the issue allows "simply the column", but turning loose cards into
  sections is the app's decision.
- The handle shares the board's sensors (mouse hold in `row` mode, distance in `handle` mode, touch hold): dnd-kit
  6.3.1 cannot set a constraint per activator.
- Only the board-level `sectionVariant` and the per-section `variant` (section wins); no new layout props.
- No gallery case: plain boards keep their slots and baselines; the card look is checked on the artifact render.

## Phases

1. Types, messages, `applyBoardSectionMove`, section variant.
2. Section drag (pointer, keyboard, preview, announcements, overlay).
3. Tests, docs, CHANGELOG.

## Acceptance

- `npx vitest run themes/theme-notion` green, branch coverage of the package >= 90 %.
- `npm run typecheck`, `npm run lint` (incl. language), `npm run build -w @softure-ai/theme-notion` green.
- Existing Board tests pass unchanged; slot fixture unchanged.

## Progress

- [x] Phase 1-3 (one commit, the phases share `Board.tsx`): types, messages (`sectionInstructions`, `sectionHandle`,
      four section announcements), `applyBoardSectionMove`, card variant, section drag (kind-filtered collision,
      keyboard targets, `sectionPreview`, overlay copy, fold carried over), README section and CHANGELOG `## Unreleased`.
      `tests/notion/Board.test.tsx` 63 tests (16 new); `npm run test:coverage` (theme-notion) 1730 of 1730, branches
      91.07 % (gate 90 %); `npm run typecheck` and `npm run build` green.
- [x] Fix after the real-browser check (Chromium, artifact page): a column whose sections were all elsewhere had a
      zero-height sections area, so the mouse could not drop a section there. The whole column is now the section
      target (`useDroppable` on `board-column`). New test "drops a section by the mouse into a column whose sections
      are all elsewhere"; Board tests 64 of 64. Chromium: keyboard move right and mouse move into the empty column
      both land, no console errors.

