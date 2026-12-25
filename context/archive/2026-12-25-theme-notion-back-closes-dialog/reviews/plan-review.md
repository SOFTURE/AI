# Plan review: theme-notion-back-closes-dialog

Verdict: approved with two fixes applied.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Warning | Reading `history.state` to decide whether to go back is wrong while a `go()` is in flight: the state is the old one until `popstate`, so a second close in the same tick would see a stale top and skip its step. | Applied: a close removes its windows from the model at once and queues a "back" op carrying the topmost token and count; the op checks the current entry when it runs, after earlier ops settled. |
| 2 | Warning | Next.js's app router reloads the page on a `popstate` to an entry without its `__NA` key. | Applied: the pushed entry spreads the current state, so the router's keys survive on it; noted in the README. |
| 3 | Suggestion | React StrictMode runs the open effect twice (push, go back, push). | Covered by the queue (the second push waits for the `popstate`); a test opens, closes and reopens in one tick. |
