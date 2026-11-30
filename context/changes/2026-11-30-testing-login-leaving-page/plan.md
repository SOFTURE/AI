# Plan: testing-login-leaving-page

## Approach
- In `submitLogin`, attach `requestfinished` and `requestfailed` listeners before the click that record each ended
  request; after `waitForResponse` gives the POST's response, wait until its request is recorded as ended (or the page
  closes), then remove the listeners (in `finally`) and run the unchanged busy check.

## Phases
### Phase 1: settle on a request that fails after its response (TDD)
- Test first (red) in `foundation/testing/tests/playwright-browser.test.ts`: a `/login-leaving` page whose action
  answers with headers at once and the body 1 s later, and which navigates to `/account` on the headers;
  `submitLogin` returns and the page is on `/account`. The test gets a 10 s timeout so the red run fails fast.
- Code, doc comment, README row for `submitLogin`, CHANGELOG `## Unreleased`.
- Done when: the new test was seen red (timeout) and then green; `npx vitest run foundation/testing` passes; typecheck,
  lint (with the language gate) and the testing build pass.

## Decisions (auto)
- Wait on the request events, not on `Response.finished()`: Playwright 1.65.1 never settles `finished()` for a request
  failed after its response, and the request events cover both endings.
- Keep `waitForResponse` for the POST: it keeps the default timeout when no POST is answered, as before.
- Released as a patch (testing 0.6.2): a behaviour fix with no API change.

## Progress
- [x] Phase 1: settle on a request that fails after its response (TDD) (478f337; red first: the new browser test timed out at 10 000 ms in `submitLogin`; after: `npx vitest run foundation/testing` 13 files, 180 passed, the browser file 17/17 three runs in a row; typecheck, ESLint, language gate and the testing build pass)
