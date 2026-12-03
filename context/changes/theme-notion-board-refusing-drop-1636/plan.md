# Plan: theme-notion-board-refusing-drop-1636

## Approach
- A ref-held `findRefusingColumnAt(point)`, refreshed on every render, walks `columnNodes` and returns the column
  whose box holds the pointer and which does not take the lifted card (`isAccepting` false, shown).
- `collisionDetection`: with pointer coordinates and such a column under them, return `[]` (no target) before the
  hit test; `lastOverId` stays as it is, so the gap fallback is unchanged.
- `handleDragOver` with no target clears the lit section header.
- Tests: a drop over a `disabled` column and over a refusing `accepts` column after passing a card of the origin
  column fires no `onMove`, reports `onDragEnd(id, null)`, restores the order and reads the `cancelled` text; a drop
  in the gap between columns still lands at the last place shown.

## Phases
### Phase 1: cancel a drop over a refusing column (TDD)
- Red tests in `tests/notion/Board.test.tsx`, then the fix, CHANGELOG `Unreleased`.
- Done when: `npm run test:coverage -w @softure-ai/theme-notion` passes with the thresholds; typecheck, lint, build.

### Phase 2: Design System artifact
- Patch the Board module of `bundle.js` with the same check; publish.

## Decisions (auto)
- Collision check over the drag-end check (research option 1).
- Patch release: a bug fix, no API change.

## Progress
- [x] Phase 1: cancel a drop over a refusing column (TDD) (fa3fe0a; red first: the two new drop tests failed with
  `onMove` called once (`toIndex: 0`), the gap test passed before and after; after:
  `npm run test:coverage -w @softure-ai/theme-notion` 79 files, 1664 passed, statements 96.48 %, branches 92 %;
  `tests/repo` 966 passed (deploy-workflows excluded locally, run in CI); `npm run typecheck`, ESLint, the language
  gate, `npm run build` and `npx softure-skills doctor` pass)
- [x] Phase 2: Design System artifact (version 136: the Board module of the minified `bundle.js` patched with the same
  collision check and the header reset, parsed with `vm.Script`; checked in Chromium on a page with the bundle: a card
  lifted, passed over the first card and released over a read-only column gives no move and keeps the order, while
  the unpatched bundle moved it (`toIndex: 2`); a drop on the first card still reorders; `lastChange` in the index)
