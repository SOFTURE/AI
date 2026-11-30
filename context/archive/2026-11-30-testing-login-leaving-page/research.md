# Research: testing-login-leaving-page

## Findings
- `foundation/testing/src/playwright/auth.ts`: `submitLogin` starts `page.waitForResponse(POST)`, clicks, then
  `await (await answered).finished()` and the busy check. `finished()` has no timeout of its own.
- Playwright 1.65.1 client (`playwright-core/lib/coreBundle.js`): `Response.finished()` races `_finishedPromise` with
  the target-closed scope. `_finishedPromise` is resolved only in `BrowserContext._onRequestFinished`;
  `_onRequestFailed` emits `requestfailed` but leaves the response's promise pending.
- Server side: when a frame commits a new document, `Frame._failInflightRequests` fails every in-flight request of the
  old document (`requestFailed(request, canceled)`); a later `loadingFinished` for it finds it no longer in flight
  (`_inflightRequestFinished` returns false) and emits nothing.
- Reproduction (scratch script, Chromium 1243): a POST answered with headers at once and its body 1 s later, the page
  calling `location.assign("/account")` on the headers. Events: `requestfailed POST /api/login net::ERR_ABORTED`, then
  `requestfinished GET /account`; `finished()` was still pending after 5 s. With the body sent at once, 300 idle
  iterations never hung: in the test the race is between the empty body's `loadingFinished` and the navigation commit,
  which CI load tips.
- The failing CI job (run 46442406691) shows the test at 60 028 ms, the vitest test timeout, with no Playwright
  timeout message: consistent with the unbounded `finished()` wait in the first `logIn` of the test.
- `page.on("requestfinished" | "requestfailed")` hand the client `Request`; `response.request()` is the same object, so
  identity matches.

## Risks
- A request that ends between the click and the moment the response is awaited: the listeners are attached before
  the click and record ended requests, so an early end is not missed.
- Listeners must be removed on every path (including a `waitForResponse` timeout), or they pile up on a page that
  submits many times.
- A page closed while waiting: Playwright fails in-flight requests on close, and the wait also ends on the page's
  `close` event.
