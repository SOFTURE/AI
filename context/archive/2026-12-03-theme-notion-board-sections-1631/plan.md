# Plan: theme-notion-board-sections-1631

## Approach
- `BoardColumnData` becomes a union: `{ items }` or `{ sections: BoardSectionData[] }`, plus `hidden?`.
  `BoardSectionData = { id, label, header, items, isOpenInitially? }`.
- Internally the board works on lists (a flat column, or one section). Preview order, droppables, sortable contexts
  and the keyboard walk lists; up and down cross into the neighbouring open section of the column; left and right
  count the place over the column's open cards and skip hidden, refusing, CSS-hidden and fully folded columns.
- A section: `board-section` with `board-section-header` (droppable, `data-over` while it is the target of a folded
  section), a `board-section-toggle` button (`aria-expanded`, `aria-controls`, chevron) labelled by the header node,
  and when open `board-section-list` (the section's droppable and sortable context). Header drops land at the end.
- `BoardMove` gains `fromSection?` and `toSection?`; `applyBoardColumnsMove(columns, move)` applies a move to the
  columns (flat and sectioned). `applyBoardMove` stays for the flat record.
- Announcements: `pickedUpInSection`, `movedInSection`, `droppedInSection` with `{section}`; the column ones stay.
- `renderColumnHeader(columnId)` under the heading row (`board-column-header-slot`); `layout="fill"`.
- Gallery case `Board[layout=fill]` with sections and a header slot; class fixture, baselines, README, CHANGELOG.

## Phases
### Phase 1: sections, header slot, fill layout (TDD)
- Tests first (red) in `tests/notion/Board.test.tsx`: sections render folded or open with the column count of cards;
  toggling; keyboard across sections and skipping folded ones; left and right into a sectioned column; drop on a
  folded header by mouse lands at the end; `onMove` with sections; announcements naming the section; header slot;
  fill layout classes; hidden column skipped; `applyBoardColumnsMove`.
- Code, gallery case, fixture, baselines, README, CHANGELOG; a Chromium check of the fill layout at 1280 px (five
  columns, no horizontal overflow) and of a fold toggle.
- Done when: `npx vitest run themes/theme-notion tests/repo` passes with coverage thresholds; typecheck, lint, build.

### Phase 2: Design System artifact
- Rebuild the Board module of `bundle.js`, add missing classes to `bundle.css`, types and the Board card; publish.

## Decisions (auto)
- Own fold header instead of `FoldRow` (research option 1); the visual matches `FoldRow` (chevron, `accent` hover).
- Sections fold by default (`isOpenInitially` false), as `FoldRow`.
- `label` required on a section: announcements and the list's name need text.
- Column slot as `renderColumnHeader(columnId)`, mirroring `renderColumnFooter`.
- Minor release of theme-notion: new optional props; `BoardColumnData` stays assignable from `{ id, label, items }`.

## Progress
- [x] Phase 1: sections, header slot, fill layout (TDD) (776a3c6; red first: the new section tests failed on the flat
  `Board`; after: `npm run test:coverage -w @softure-ai/theme-notion` 79 files, 1661 passed, statements 96.45 %,
  branches 91.68 %; `tests/repo` 1047 (319 deploy-workflows after installing `openssh-client`); `notion-slots.json` by
  `UPDATE_FIXTURES=1` (only the new `Board[layout=fill]` case added); `npm run test:visual` 256 passed after the four
  `gallery.png` baselines were regenerated in Chromium 1243; Chromium check of `Board[layout=fill]` at 1280 px: two
  columns of 330 px side by side, no horizontal overflow, the folded section opens on a click of its title, light and
  dark; at 390 px the columns stack; no console error; `npm run typecheck`, ESLint, the language gate and
  `npm run build` pass)
- [x] Phase 2: Design System artifact (version 134-135: the Board module of `bundle.js` rebuilt with esbuild from
  `Board.tsx`, `board-move.ts` and `Sortable.tsx` (react from `window.React`), now also exporting
  `applyBoardColumnsMove`; 8 rules appended to `bundle.css` (`px-0.5`, `data-[over]:bg-accent-strong`, six `xl:` rules);
  types in `index.d.ts`; the Board card shows sections, a header button and `layout="fill"`; checked in Chromium at
  1400 px (three equal 459 px columns, a keyboard move into the open section, a fold opened) and 390 px (stacked), light
  and dark, no console error)
