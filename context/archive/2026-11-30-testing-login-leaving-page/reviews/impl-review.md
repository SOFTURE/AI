# Implementation review: testing-login-leaving-page

Verdict: approve.

- Matches the plan: `submitLogin` records request ends from before the click, waits for the POST's request to finish
  or fail (or the page to close), removes its listeners in `finally`, then runs the unchanged busy check; the doc
  comment says why `Response.finished()` is not used. `logIn` and `signInPerFile` inherit it with no change.
- Test: the new `/login-leaving` page navigates on the headers and gets its body 1 s later; the test timed out (10 s)
  before the fix and passes after it, with the POST recorded as failed and the page on `/account`. The existing
  refusal, resetting-form, streaming-body and per-file sign-in tests pass unchanged (the file run three times, 17/17).
- `waitForResponse` still bounds a login that never answers with the page's default timeout.
- README row and CHANGELOG `## Unreleased` describe the change; no API change, so a patch.
- No finding.
