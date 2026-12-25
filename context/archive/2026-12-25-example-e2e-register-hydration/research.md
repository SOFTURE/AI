# Research: example-e2e-register-hydration

## The failure
- Run https://github.com/SOFTURE/AI/actions/runs/51851982112/job/160306922734 (PR #2065, a version bump): the test
  failed at `expect(page.getByTestId("account-email")).toBeVisible()` right after the register form's submit, after
  the full 5 s expect timeout (test 5.4 s). No server error in the log.
- The server was not cold: the four tests before it (same file, both workers) had already registered through the same
  form in 1.4 to 1.7 s each. So the issue's guess (first compile of the register action) does not hold for a
  `next start` build, and the title's "cold run" is only a guess.
- At the same moment the other worker's test ("a client navigation without Next-Url keeps the tag") took 5.6 s, against
  2.1 s in the re-run and 2.4 s locally: the server answered both workers several seconds late for a moment. The
  sign-up action (password hash, writes, redirect render) plus such a stall overran the 5 s `expect`, which is the only
  wait between the click and the landing page.
- Searched the failed jobs of the last 40 failed e2e runs: this test failed only this once.

## What was ruled out
- A click before hydration: with every JS chunk delayed 0.3 to 3 s (scratch spec, `page.route`), React replays the
  early submit after hydration and the sign-up lands every time. `waitForInteractive` would not change the outcome.
- Repetition: the file passed 195 times locally (`--repeat-each 15 --workers 4`); the failure needs a slow answer.

## Reproduction
- Holding the sign-up action's answer for 6 s (`page.route("**/register")`, `route.fetch()`, wait, `route.fulfill`)
  fails the test exactly as CI did: `toBeVisible` timeout 5000 ms, element not found, 5.5 s.

## The pattern to reuse
- `submitLogin` in `@softure-ai/testing/playwright` already solves this for the login form: it waits for the action's
  POST and the end of its request (the landing page's render streams in the body), counted against the test timeout,
  and only then lets the test assert. The register helper `registerAccount` does not, and the file submits the
  register form by hand in three places (`registerFromLogin`, the signed-in visitor's `beforeEach`, the failing test).

## Found on the way
- `useGuardedActionState` (`@softure-ai/ui`) catches Next's `NEXT_REDIRECT` rejection of a server action that
  redirects: every successful sign-up logs "A form's server action rejected Error: NEXT_REDIRECT" and sets the
  form's "unexpected" error state before the navigation. Not the cause of this failure (the router navigates anyway),
  filed as an issue of its own.
