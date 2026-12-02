# Plan: theme-notion-row-actions-touch-trigger

## Approach
- `RowActionsMenu` trigger: `size="icon"` becomes `size="icon-touch-compact"` (44 x 44 below `md`, 28 x 28 from `md`).
- `SortableHandle`: keep `size="icon-sm"`, add `max-md:size-touch-target` to its classes (44 x 44 below `md`,
  24 x 24 from `md`).

## Phases
### Phase 1: touch sizes (TDD)
- Tests first (red): `tests/notion/RowActionsMenu.test.tsx` (trigger has `size-touch-target` and `md:size-7`, and
  `data-size="icon-touch-compact"`), `tests/notion/Sortable.test.tsx` (handle has `max-md:size-touch-target` and
  `size-6`).
- Code, README "Touch sizes" note, CHANGELOG `## Unreleased`, fixtures and visual baselines if they change.
- Done when: `npx vitest run themes/theme-notion` passes; typecheck, lint and build pass; a Chromium check at 390 px
  and 1280 px shows 44 px and 28/24 px.

### Phase 2: Design System artifact
- Patch the bundled trigger size and the handle class, add any missing css rule, publish.

## Decisions (auto)
- Built-in responsive size instead of a `size="touch"` prop: the issue's first proposal, matches the menu items, and
  every app wants it; an app that wants another size still passes `className`.
- The trigger uses the existing `icon-touch-compact` size; the handle a raw `max-md:` class because no compact size
  pairs 44 px with `icon-sm`, as `HelpTooltip` does.
- Released as a minor unless a dependent package's range on theme-notion would break; checked at release.
- `TableViewSettings` rows draw the 44 px handle too, so their label moves 20 px right on a phone; accepted, the
  handle is the row's drag target there and the issue asks for the touch size wherever the handle sits.

## Progress
- [x] Phase 1: touch sizes (TDD) (red first: `npx vitest run themes/theme-notion/tests/notion/{RowActionsMenu,Sortable}.test.tsx` 2 failed on the missing touch classes; after: `npx vitest run themes/theme-notion` 77 files, 1631 tests passed; slot fixture by `UPDATE_FIXTURES=1`; phone `gallery.png` and `TableViewSettingsOpen.png` baselines regenerated in Chromium 1243 (252 visual tests passed); Chromium check on the gallery: at 390 px trigger 44 x 44 and handle 44 x 44, at 1280 px trigger 28 x 28 and handle 24 x 24; typecheck, ESLint, language gate and `npm run build` pass)
- [x] Phase 2: Design System artifact (version 127-128: trigger `size:"icon-touch-compact"` and the handle's `max-md:size-touch-target` patched into the minified `bundle.js` (both `SortableHandle` copies, main bundle and the Board module), notes on the List and SortableList cards, `lastChange` in the index; `bundle.css` already had both rules; checked with `node vm.Script` and in Chromium on the card previews: trigger 44 x 44 at 390 px and 28 x 28 at 1280 px, handle 44 x 44 and 24 x 24, no console error)
