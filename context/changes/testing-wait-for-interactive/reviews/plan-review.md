---
change_id: testing-wait-for-interactive
verdict: approved
---

# Plan review

- Intent covered: all four navigations, the test's own page and contexts opened through the worker's `browser`,
  as the issue asks. The signal is the one the issue names (`__next_f` + `next-route-announcer`), not the fiber key.
- Failure mode: a Next page that never commits fails the navigation after 30 s naming the URL, instead of hanging or
  silently going on; `settleHydration: false` turns it off and `{ timeout }` bounds it, the same shape as
  `settleServerActions`.
- Risk: patching the worker's `browser` leaks into other tests if not removed. The plan removes it at the end of
  each test; tests of a worker run serially. Double wrapping of the default context is avoided by a tracked set.
- Risk: two trackers shadowing the same method. The shared wrapper restores what it shadowed, so dispose order does
  not matter.
- Test first: the rebuilt-body fake page reproduces the lost click deterministically (old button ignores clicks).

Verdict: approved.
