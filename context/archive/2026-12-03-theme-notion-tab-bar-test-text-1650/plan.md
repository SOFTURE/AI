# Plan: theme-notion-tab-bar-test-text-1650

## Approach
Add a `getAccessibleText(html)` helper to `TabBar.test.tsx` that parses the markup in a happy-dom `Window`, removes
every `aria-hidden="true"` subtree and returns `textContent`; the status test uses it instead of the two regexes.

## Phases
### Phase 1: accessible text from a DOM
- Helper and test change in `themes/theme-notion/tests/notion/TabBar.test.tsx`.
- Evidence: the test passes; a liveness check (the helper on markup without the `sr-only` label) fails; no
  tag-stripping regex left in the file (`grep`).

## Decisions (auto)
- Fix the test rather than ask for a dismissal: the pattern is gone and the assertion gets stronger (all hidden
  subtrees, not only the first span).
- No release and no Design System artifact change: nothing under `src/` changes and tests are not published.

## Progress
- [x] Phase 1: accessible text from a DOM (1b9c449; `npx vitest run themes/theme-notion/tests/notion/TabBar.test.tsx`:
  20 passed. Liveness: with the status label marked `aria-hidden` in `TabBar.tsx` (temporary, reverted) the test fails
  with `Received: "ASYSTENT"`; the old regex version would have passed on that markup. `grep 'replace(/<'` on the file:
  no hit. typecheck and ESLint on the file clean.)
