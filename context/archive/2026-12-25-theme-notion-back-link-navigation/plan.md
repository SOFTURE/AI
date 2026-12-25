# Plan: theme-notion-back-link-navigation

## Approach
Record a click on a same-origin link (capture phase, main button, no modifier, no `download`, same tab). A release
inside one second of it skips the going back and leaves its entries; the note is cleared after the releases of that
step. Every `popstate` (the user's or the stack's own) that lands on an entry carrying a token of a window that is no
longer open goes back one more step, swallowed like the stack's other `go()` calls.

## Phases
1. **Stack, test-first.** Unit tests with the fake history and a fake clock: a link-closed window's entry stays and the
   router's later push is not undone; one back steps over it; nested windows; the note expires; the note counts for one
   step only; an entry from before a reload is stepped over; back onto an open window's entry is unchanged.
2. **Roots and listener.** happy-dom tests: a link in a sheet lands on its page; one back returns to the page below; a
   link in a dialog inside the sheet; a link to another site keeps the usual going back.
3. **Release.** README, CHANGELOG 0.65.2, version bump; the adopting app's e2e menu specs on the new version.

## Done when
- New tests green; the theme's suites, typecheck, ESLint, language gate and CI green; 0.65.2 published; the adopting
  app's menu e2e specs pass on it.

## Progress
- [x] 1 Stack, test-first (`tests/lib/back-layers.test.ts`, 7 new tests, 23 in the file)
- [x] 2 Roots and listener (`tests/ui/close-on-back.test.tsx`, 4 new tests, 15 in the file, 8 shuffled runs green)
- [x] 3 Release (README, CHANGELOG 0.65.2, version bump; published by auto-release after the merge)
