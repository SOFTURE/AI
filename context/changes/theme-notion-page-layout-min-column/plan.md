# Plan: theme-notion-page-layout-min-column

## Approach
One phase, the red browser test first.

## Phases
### Phase 1: PageLayout minimum column
- Test first (`themes/theme-notion/visual/fit.spec.ts`): a clone of the gallery's `PageLayout` in a 358 px parent
  (a 390 px phone minus the shell's padding) with a direct child holding a 60-character word in a `break-words`
  block: the layout and the child stay within the parent and the layout does not scroll sideways.
- `PageLayout.tsx`: add `grid-cols-1`; doc comment says why. Unit tests updated to the class list.
- CHANGELOG `## Unreleased`.
- Done when: the new spec fails before and passes after (Chromium), `npx vitest run themes/theme-notion`,
  `npm run typecheck`, `npm run lint` pass.

## Progress
- [ ] Phase 1: PageLayout minimum column
