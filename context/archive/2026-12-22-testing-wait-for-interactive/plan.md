---
change_id: testing-wait-for-interactive
status: archived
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

- [x] Phase 1: the wait and its tracker (b6e930d; red first: 5 of 9 browser tests failed against a no-op stub,
  `vitest run foundation/testing/tests/playwright-hydration.test.ts playwright-actions.test.ts`: 15 of 15 pass)
- [x] Phase 2: the `test` fixtures (71f38fa; the Playwright-runner fixture `tests/fixtures/hydration`: 6 of 6 pass,
  run from Vitest: 10 of 10)
- [x] Phase 3: docs, changelog, gates (README, CHANGELOG `## 0.9.0`, version 0.9.0; `npm run typecheck` 0,
  `npm run lint` 0, `vitest run foundation/testing tests/repo`: 1584 passed, 118 skipped; build 0)
- [x] Implementation review (reviews/impl-review.md, approved)
