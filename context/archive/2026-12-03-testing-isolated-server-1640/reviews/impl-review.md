# Implementation review: testing-isolated-server-1640

Verdict: approve after one fix (04300b1).

- Matches the plan: `trackServerActions` tracks `next-action` POSTs on the context's request events and wraps
  `goto`/`reload`/`goBack`/`goForward` of every page, open or later; `startIsolatedServer` checks the port,
  runs `prepare`, spawns `start` as a process group leader, waits for the health path and stops the group;
  `test` adds the `isolatedServer` worker option, the `appServer` worker fixture, the `baseURL` override and
  the `settleServerActions` option (default on) wired into `context`.
- Finding (fixed): the round trip into the page had no bound. A page held by an open `alert` answers no
  `evaluate`, so the navigation would have hung until the test timeout. It is now bounded at 1 s and skipped on
  `about:blank` (no extra step before a test's first `goto`); a new test with an open alert hung before the fix
  (15 s timeout) and passes after it.
- Tests: the click-then-goto tests were red before the tracker and turn red again without the page round trip, so
  each part is load-bearing. The runner test drives `playwright test` with 2 workers and a config `baseURL` that
  answers nothing, so it passes only through the override; both ports are seen. Process-group stop is proved with a
  grandchild that ignores SIGTERM.
- API: additive; `test` users get settling by default, which only delays a navigation while an action is pending.
  README section and rows, CHANGELOG `## Unreleased`; a minor (0.7.0).
- Known limit, documented: process groups are POSIX only.
