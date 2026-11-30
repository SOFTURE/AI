# Implementation review: testing-login-body-wait

Verdict: approve.

- Matches the plan: `submitLogin` awaits `finished()` on the POST response it already waited for, then runs the
  unchanged busy check; the doc comment says why. `logIn` and `signInPerFile` inherit it with no change.
- A failed request still reaches the busy check (`finished()` returns the error), so the helper keeps asserting
  nothing about the outcome; the existing refusal, resetting-form and per-file sign-in tests pass unchanged.
- Test: the issue's acceptance, a body sent 5.5 s after the headers, failed before the fix at the busy check and
  passes after it, and the page shows the body once `submitLogin` returns.
- README row and CHANGELOG `## Unreleased` describe the change; no API change, so a patch.
- No finding.
