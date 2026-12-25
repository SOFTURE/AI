# Implementation review: example-e2e-register-hydration

Verdict: approve.

- The three hand-written register submits of the file (`registerFromLogin`, the signed-in visitor's `beforeEach`,
  the signed-out visitor's test) go through `submitRegisterForm`, which waits for the POST to `/register` and the end
  of its request before the test asserts; the assertions themselves are unchanged.
- The predicate matches the server action call and the plain form post alike, so the no-JavaScript test (which also
  waits for its 303) keeps passing; the "sign-up action answers" test keeps its own `x-action-redirect` wait.
- Red and green evidence recorded on the Progress item; no timeout raised, no retry, nothing skipped.
- Only the example's e2e changes: no package, no release.
