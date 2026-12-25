# Plan: example-e2e-register-hydration

## Approach
One local helper in `examples/next-app/e2e/analytics-channel.spec.ts`, `submitRegisterForm(page)`: it clicks the
submit button and waits for the sign-up's POST to `/register` (server action call, or the plain form post without
JavaScript) and for the end of that request, as `submitLogin` does for login. Every hand-written register submit of
the file goes through it; the assertions on the landing page stay as they are.

## Decisions (auto)
- D1 Fix the spec, not `@softure-ai/testing`: the issue is about this file, and a new helper in the testing package
  would need a release for one caller. `registerAccount`'s own wait is a separate question; not changed here.
- D2 No longer timeouts and no retries: the wait is on the answer itself, counted against the test timeout (30 s).
- D3 The request end is watched through `requestfinished`/`requestfailed` (as in `submitLogin`), not
  `Response.finished()`, which never settles for a request the leaving page cuts off.
- D4 No `waitForInteractive` before filling: a submit before hydration is replayed by React (research).

## Phase 1 (red test first)
- Red: the failing test with the sign-up answer held for 6 s fails as in CI (temporary `page.route`, not committed).
- Add `submitRegisterForm` and use it in `registerFromLogin`, the signed-in visitor's `beforeEach` and the failing
  test; the same held answer then passes. Remove the temporary route.
- Done when: the file passes locally (repeated), `npx eslint examples`, typecheck and the language gate are clean.

## Risks and rollback
- Test code only; no package, no release. Rollback: revert the PR.

## Progress
- [x] Phase 1 (33eaec1): red first, the failing test with the sign-up answer held for 6 s failed as in CI
  (`toBeVisible` timeout 5000 ms, element not found, 5.5 s); with `submitRegisterForm` the same held answer passed
  (7.9 s). Without the hold: the file passed 65 times (`--repeat-each 5 --workers 3`), including the no-JavaScript
  sign-up. `npx eslint` on the spec, the example's `tsc --noEmit`, root typecheck and the language gate clean.
