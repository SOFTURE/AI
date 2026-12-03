# Research: testing-isolated-server-1640

## Findings
- `foundation/testing/src/playwright/test.ts` extends Playwright's `test` with `clientAddress` and overrides `context`
  and `request`. New fixtures go into the same `base.extend`, so apps that already import this `test` get them.
- Playwright 1.65.1 (`playwright/lib/index.js`): `baseURL` is an option fixture (test scope) read by
  `_combinedContextOptions`, which feeds every browser context and, through `runBeforeCreateRequestContext`, every
  `playwright.request.newContext()` that does not set the key itself. Overriding the `baseURL` fixture therefore moves
  `page`, `context` and this package's `request` to the worker's server with no other change.
- A test fixture may depend on a worker fixture; a worker option is declared `[default, { scope: "worker", option:
  true }]`. `workerInfo.parallelIndex` is stable per slot (0..workers-1) and reused by a replacement worker after a
  failure, so the port is reused: the old worker's teardown (which runs on a failure too) must have freed it.
- Next.js server actions are `fetch` POSTs with a `Next-Action` header; Playwright's `request.headers()` lower-cases
  names. `requestfinished`/`requestfailed` on the context cover both endings (testing 0.6.2's lesson:
  `Response.finished()` never settles for a request failed after its response).
- A click returns once the input events are dispatched; React may issue the action's `fetch` a task later, so the
  request event can arrive after the test already called `goto`. A round trip into the page (`evaluate` of a
  `setTimeout(0)` promise) lets the page's pending task run and its `requestWillBeSent` arrive first: both travel on
  the same renderer session, in order.
- Page methods are plain prototype methods; an own property on the page instance (`page.goto = …`) wraps them for that
  page only. Pages opened later in the context arrive through `context.on("page")`.
- Process group: `spawn(…, { detached: true })` makes the child a group leader on POSIX; `process.kill(-pid, signal)`
  reaches `npm`/`next` and their children. `next start` exits on SIGTERM.

## Risks
- A stale server from a crashed worker still on the port: the health check would pass against it. Check that the port
  is free before starting and fail naming it.
- A server that exits during start: fail at once with the tail of its output instead of waiting for the timeout.
- An action that never answers: the settle wait is bounded (`timeout`, default 30 s) and fails naming the pending
  action, instead of hanging until the test timeout.
- A page closed with an action pending: Playwright may emit no event for it; drop that page's pending requests on
  `close`.
