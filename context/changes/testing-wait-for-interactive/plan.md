---
change_id: testing-wait-for-interactive
status: in_progress
---

# Plan: navigations wait until a Next.js page is interactive

Input: change.md, research.md. Complexity: small (one package, one new module, fixture wiring).

## Phase 1: the wait and its tracker (red test first)

Files: `foundation/testing/src/playwright/hydration.ts` (new), `navigations.ts` (new, shared wrapper),
`server-actions.ts` (uses the shared wrapper), `index.ts`, `tests/playwright-hydration.test.ts` (new).

- `waitForInteractive(page, { timeout? })`: resolves at once on a page without `__next_f` (or `about:blank`, a closed
  page); otherwise waits (`page.waitForFunction`) until `next-route-announcer` is in the document, failing after
  `HYDRATION_TIMEOUT_MS` (30 s) with an error that names the page's URL.
- `trackHydration(context, { timeout? })` returns `{ dispose() }`: wraps the four navigations of every page of the
  context so they wait for it after the navigation returns; `waitUntil: "commit"` skips the wait.
- The shared wrapper restores the method it shadowed on dispose, so the two trackers stack in either order.
- Evidence: a Vitest browser test on a fake Next page whose body is rebuilt 300 ms after `load` (the old button
  ignores clicks): with the tracker a click right after `goto` and after `reload` lands; it fails without the
  implementation (red first). Plus: a plain page does not wait, the timeout names the URL, `commit` skips, dispose
  restores both trackers.

## Phase 2: the `test` fixtures

Files: `test.ts`, `tests/fixtures/hydration/*` (new), `tests/playwright-hydration.test.ts`.

- Option `settleHydration: boolean | { timeout? }` (default `true`). The `context` fixture installs `trackHydration`.
- An auto fixture applies both trackers (with the test's options) to every context the test opens through
  `browser.newContext()` / `browser.newPage()` for the test's duration, skipping a context already tracked.
- Evidence: a Playwright-runner fixture (like `fixtures/isolated-server`) with specs for `page`, a
  `browser.newContext()` page and a `browser.newPage()` page, clicking right after `goto`; run from Vitest.

## Phase 3: docs, changelog, gates

README (Server actions section, exports table), CHANGELOG `## Unreleased` entry with the react/react#37835 note.
Gates: typecheck, lint (incl. language), the package's tests, build.

## Progress

- [ ] Phase 1: the wait and its tracker
- [ ] Phase 2: the `test` fixtures
- [ ] Phase 3: docs, changelog, gates
- [ ] Implementation review
