# Plan: testing-login-body-wait

## Approach
- In `submitLogin`: `const response = await answered; await response.finished();` before the busy check, and the doc
  comment says why (a redirecting action streams the landing page's render in the body).

## Phases
### Phase 1: wait for the body (TDD)
- Test first (red) in `foundation/testing/tests/playwright-browser.test.ts`: a `/login-streaming` page whose action
  answers with headers at once and the body 5.5 s later, and which clears the busy button only after reading the
  body; `submitLogin` passes and the page shows the body afterwards.
- Code, README row for `submitLogin`, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run foundation/testing` passes; typecheck, lint (with the language gate) and the testing
  build pass.

## Decisions (auto)
- Take the issue's proposal as is: wait for `finished()` instead of raising the busy check's timeout, so the server
  render counts against the test timeout and the 5 s budget covers only React's commit.
- Ignore the value `finished()` returns: a failed request leaves the outcome to the test, as before.
- Released as a patch: a behaviour fix with no API change.

## Progress
- [x] Phase 1: wait for the body (TDD) (6e7fe29; red first: the new browser test failed at `toHaveCount(0)` after 5000 ms with the busy button still present (14 polls); after: `npx vitest run foundation/testing` 13 files, 179 passed; typecheck, ESLint, language gate and the testing build pass)
