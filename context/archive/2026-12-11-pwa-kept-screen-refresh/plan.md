# Plan: pwa-kept-screen-refresh

## Approach
`kept-screen-refresh.ts` in `@softure-ai/pwa/react`: a `ScreenClock` (the smallest device-minus-server gap seen, and
the renders already refreshed), `noteScreenRender(clock, renderedAt, now)` (lowers the gap), `getScreenAgeMs(clock,
renderedAt, now)` (pure) and `watchKeptScreenRefresh({ renderedAt, refresh, clock, isOnline, now, document,
staleAfterMs })`: notes the render, then refreshes once when the age reaches `staleAfterMs` (`KEPT_SCREEN_STALE_MS`,
30 s) while online and visible, or when the document turns visible later with a copy that old. The first render a
clock sees has age 0 by definition. `useKeptScreenRefresh({ renderedAt, refresh, staleAfterMs })` runs it in an effect
on a module-wide clock (`keptScreenClock`; `resetKeptScreenClockForTest()`), so every showing of a screen is checked.

## Phases
1. **Core and hook, test-first.** `kept-screen-refresh.test.ts`: first render age 0; a later fresh render with a smaller
   gap lowers it; a copy 31 s old refreshes once, 29 s not; skew of an hour (device ahead or behind) refreshes nothing
   for a fresh copy; offline and hidden ask nothing, a hidden copy refreshes when shown; one render refreshed once per
   clock; cleanup removes the listener. `use-kept-screen-refresh.test.tsx`: a remount of the same render after 40 s
   refreshes with the latest callback, a new render does not.
2. **Docs and version.** README (section 5 kept page, section 10 hooks), CHANGELOG, 0.9.0.

## Done when
- The new tests pass; the pwa suite, typecheck, ESLint and the language gate green; CI on the pull request green.

## Progress
- [x] 1 Core and hook with tests (pwa suite 448 green, 15 new; typecheck, ESLint, language gate green)
- [x] 2 Docs and version (README sections 5 and 10, CHANGELOG, 0.9.0 in package.json, module.json, the manifest and the lockfile)

## Decisions (auto)
- A module-wide clock rather than one per hook: the gap is a fact of the tab, learnt from every screen.
- No sessionStorage note (unlike the kept page): the clock lives as long as the document, and a reload starts fresh.
