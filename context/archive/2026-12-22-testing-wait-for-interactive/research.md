---
change_id: testing-wait-for-interactive
---

# Research

- `foundation/testing/src/playwright/server-actions.ts` already wraps `goto`, `reload`, `goBack` and `goForward` per
  page (an own property shadowing the prototype method, deleted on `dispose`), for every page of the context, now and
  later (`context.on("page")`). The `test` fixture `context` installs it; `settleServerActions` switches it.
- `browser.newPage()` in Playwright 1.66 calls `this.newContext(options)` (client `Browser.newPage` in
  `playwright-core/lib/coreBundle.js`), so an own `newContext` on the worker's `browser` covers both. The `browser`
  fixture is worker-scoped; tests of a worker run one after another, so a test-scoped patch that is removed at the
  end of the test touches no other test.
- `page.waitForFunction` keeps polling across a navigation (probe: a page that leaves for another after 300 ms, the
  second adds `next-route-announcer` after 300 ms; the wait resolved after 615 ms on the second page). A client
  redirect right after `load` therefore does not fail the wait.
- Next.js App Router pages define `self.__next_f` in inline scripts of the streamed HTML, so at `load` (and at
  `domcontentloaded`) the marker is there. With `waitUntil: "commit"` the document may not be parsed yet, so the
  caller asked for less than an interactive page: no wait then.
- A node's `__reactFiber$` key is set before React gives up on the node (the issue), so it cannot be the signal.
  `next-route-announcer` is appended by the root layout router after the first commit, also after a rebuild.
- `openPageAsNewClient(browser)` opens its page through `browser.newContext`, so it is covered by the same patch.
