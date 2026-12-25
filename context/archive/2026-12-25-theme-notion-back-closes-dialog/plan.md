# Plan: theme-notion-back-closes-dialog

## Approach
A module-level stack (`src/lib/back-layers.ts`) models the history entries the open windows own. Opening a window
pushes an entry `{ ...history.state, __sftBackLayer: token }` at the current URL. A `popstate` that is not ours reads the
token of the entry it landed on and closes every window above it, top first. Closing a window another way (its
`open` turned false, or it unmounted) removes it and every window above it from the stack and, when the current entry
is the topmost of them, calls `history.go(-n)` once; the `popstate` that follows is swallowed. Operations queue behind an
unfinished `go()`. `useCloseOnBack(isOpen, onClose, isEnabled)` wires a root to the stack; the three roots hold the
open state (controlled or uncontrolled) so they can close themselves.

## Phases
1. **Stack and hook, test-first.** `tests/lib/back-layers.test.ts` with a fake history whose `go()` fires `popstate`
   asynchronously: open pushes one entry with the current state kept; back closes the top only; nested close one at a
   time; close by the app goes back once and leaves no extra step; parent closed with a child open goes back twice in
   one `go(-2)`; child then parent closed in one tick goes back twice in order; route change (entry no longer current)
   goes nowhere; reopen while a `go()` is in flight pushes after its `popstate`; a back to an entry outside the stack
   closes all; disabled pushes nothing.
2. **Roots.** `Dialog`, `Sheet`, `AlertDialog` take `closeOnBack`; `tests/ui/close-on-back.test.tsx` (happy-dom with the
   fake history): back closes each kind and calls `onOpenChange(false)`, uncontrolled `defaultOpen` closes, Escape and
   the close button leave no entry, `closeOnBack={false}` pushes nothing, a confirmation over a dialog closes alone.
3. **Real browser check.** A Playwright script against a page bundled from the source: back gesture closes a dialog,
   the next back leaves the page; nested; close button then back leaves the page.
4. **Release.** README, CHANGELOG 0.65.0, version bump.

## Done when
- New tests green and failing on 0.64.2; the theme's suites, typecheck, ESLint, language gate, CI green; the browser
  check passes; 0.65.0 published by auto-release after the merge.

## Progress
- [x] 1 Stack and hook, test-first (`tests/lib/back-layers.test.ts`, 14 tests with a fake history)
- [x] 2 Roots (`tests/ui/close-on-back.test.tsx`, 9 tests in happy-dom; upstream deltas for the three roots; the theme's
  88 files, 1883 tests pass; typecheck, ESLint, language gate clean)
- [x] 3 Real browser check (Chromium via Playwright, a page bundled from the source under React StrictMode: back closes
  the dialog and stays on the page, the next back leaves it; nested close one at a time; Escape then back leaves the
  page; a cancelled confirmation then back closes the dialog, the next back leaves the page; no page errors)
- [x] 4 Release (README, CHANGELOG 0.65.0, version bump; published by auto-release after the merge)
