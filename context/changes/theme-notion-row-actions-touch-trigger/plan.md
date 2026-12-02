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
- Released as a minor: visible size change of existing components on phones, no API change; dependents' `^0.x`
  ranges are unaffected by a minor of theme-notion only where they pin it, checked at release.

## Progress
- [ ] Phase 1: touch sizes (TDD)
- [ ] Phase 2: Design System artifact
