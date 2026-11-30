# Research: testing-login-body-wait

## Findings
- `foundation/testing/src/playwright/auth.ts`: `submitLogin` fills the form, starts
  `page.waitForResponse((response) => response.request().method() === "POST")`, clicks submit, awaits it, then
  `expect(page.locator("form button[aria-busy]")).toHaveCount(0)` with the default expect timeout (5 s).
- Playwright emits `response` (and resolves `waitForResponse`) when the headers arrive; `Response.finished()` resolves
  when the body has been received (`null`) or the request failed (an `Error`, returned, not thrown).
- React clears the button's busy state in the render that commits after the action's response, so the busy check
  needs only React's commit once the body is in; the body is the variable part (the issue measures 5 to 600 ms under
  load in an adopting app, and over 5 s in its failing CI run).
- `logIn` calls `submitLogin`; `signInPerFile` calls `logIn` on every later sign-in.
- `foundation/testing/tests/playwright-browser.test.ts` serves plain HTML pages from a Node server; the
  `/login-resetting` page already imitates a form action (busy button, late reset). A new page can read a POST
  response whose body the server sends 5.5 s after the headers; the root Vitest `testTimeout` is 60 s.

## Risks
- A failed request: `finished()` returns an error instead of throwing, so the busy check still runs and the test
  checks the outcome, as today.
- The extra wait counts against the test timeout, which is what the issue asks for.
