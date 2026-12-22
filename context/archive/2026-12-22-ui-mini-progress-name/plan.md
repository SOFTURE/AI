# Plan: ui-mini-progress-name

## Approach
One phase, tests first: a type test that rejects an unnamed `MiniProgress` and runtime tests for both naming shapes,
then a Tabs test for `aria-controls` on unmounted panels; then the type union and the Tabs fix, callers updated.

## Phases
### Phase 1: named MiniProgress, Tabs aria-controls
- Tests first (`foundation/ui/tests/app-components-960.test.tsx`, `tests/adoption-gaps-252.test.tsx`):
  `// @ts-expect-error` on `<MiniProgress value={10} />` (typecheck fails before the fix); the accessible name from
  `aria-label` and from `aria-labelledby`; unselected tabs without `aria-controls`, an `isAlwaysMounted` tab keeping it
  and pointing at an existing element.
- `progress-bar.tsx`: `MiniProgressName` union, exported; `tabs.tsx`: conditional `aria-controls`.
- Callers: ui tests and theme-flat-paint's test pass a name.
- README note, CHANGELOG `0.3.13`, version bump.
- Done when: ui and theme-flat-paint tests, typecheck and lint pass.

## Progress
- [x] Phase 1: named MiniProgress, Tabs aria-controls (6744a9e; red first: typecheck TS2578 on both `@ts-expect-error` and the Tabs test failing; after: `npx vitest run foundation/ui themes/theme-flat-paint` 772 passed, `npm run typecheck` and ESLint green)
- [x] Rework after review: default name from `miniProgress.label` copy instead of a required type (non-breaking for a
  patch); test: an unnamed bar is named "Progress", a `messages` override wins, a blank `aria-label` falls back;
  `npx vitest run foundation/ui` 688 passed, typecheck green
