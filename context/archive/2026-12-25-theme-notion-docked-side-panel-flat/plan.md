# Plan: theme-notion-docked-side-panel-flat

## Approach
Add `data-[layout=list]:shadow-none` and `data-[layout=beside]:shadow-none` to the panel's class list; update the comment,
README and CHANGELOG; patch version 0.65.1.

## Decisions (auto)
- D1 `beside` goes flat with `list`: both are docked and shrink the canvas; a shadow there falls on the page, not on a layer below.

## Phase 1 (test-after)
- Tests in `tests/notion/SidePanel.test.tsx`: docked layouts carry `shadow-none`, floating ones keep `shadow-menu`.
- Done when: the SidePanel tests, typecheck, lint and the language gate are green.

## Risks and rollback
- An app that relied on the shadow to set a `beside` panel apart from the canvas now sees only its border. Rollback: revert.

## Progress
- [x] Phase 1: 4 new tests, 15 of 15 SidePanel tests pass (`npx vitest run themes/theme-notion/tests/notion/SidePanel.test.tsx`).
