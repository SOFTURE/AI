# Plan: fold-row-reports-open-change

## Approach
`FoldRowDetails` passes `onToggle={(event) => onOpenChange(event.currentTarget.open)}` to the `<details>` when the prop
is given (no handler otherwise). README `FoldRow` paragraph, CHANGELOG 0.62.0, version bump.

## Phases
1. **Prop, test-first.** `tests/notion/FoldRow.open-change.test.tsx` (happy-dom): calls on open and fold; a client
   row with `useState` renders its children only while open, with and without `actions`; the static markup with the
   callback equals the markup without it.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.62.0 released.

## Progress
- [x] 1 Prop, test-first (2 of 3 new tests failed with the old component, 24 of 24 pass in the FoldRow files)

## Decisions (auto)
- No `isOpen` controlled prop: the native element keeps its own state, as `isOpenInitially` already documents.
