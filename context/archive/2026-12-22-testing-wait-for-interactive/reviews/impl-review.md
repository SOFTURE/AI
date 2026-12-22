---
change_id: testing-wait-for-interactive
verdict: approved
---

# Implementation review

- Plan followed: `hydration.ts` (wait + tracker), `navigations.ts` (one layered wrapper per page, shared with
  `trackServerActions`), fixtures `settleHydration` and `_settleOpenedContexts` in `test.ts`, exports, README,
  CHANGELOG.
- Red first: with a no-op `trackHydration` / `waitForInteractive`, 5 of the 9 browser tests failed (the click tests,
  the timeout test, the dispose test, the announcer wait); all pass with the implementation.
- Edge cases checked: a navigation that throws does not wait; a closed page and `about:blank` resolve at once; a page
  that navigates itself during the wait is followed (`waitForFunction` survives it); `waitUntil: "commit"` skips;
  dialogs are auto-dismissed by Playwright without a listener, so they cannot hold the wait.
- Layering: trackers stop in either order (test "gives the pages their own navigations back on dispose"); the
  `browser.newContext` shadow is removed after each test (fixture spec checks it in `afterAll`), and the default
  context is not wrapped twice (`SETTLED` set).
- Behaviour change for adopters: a Next.js page that never commits now fails its navigation after 30 s instead of
  passing; that is the intended signal and `settleHydration: false` opts out. Minor bump (0.9.0): no workspace package
  depends on `@softure-ai/testing` by range.

Verdict: approved.
