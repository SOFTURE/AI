---
change_id: testing-bench-budgets
verdict: approved
---

# Plan review

- Intent covered: every item the issue lists under "What the package would own" maps to a phase (budgets, stats,
  CPU reference, benchmarked server, cold/warm, three sections, local-Postgres refusal, the command and its exit codes,
  one-table report, coverage guard). The app keeps the seed, routes, scenarios and values.
- Dependency: statements come from #2050's counter; the plan uses its agreed API (cumulative read, difference per
  request) and waits for its merge instead of writing a second counter.
- Determinism: no unit test asserts a duration; server tests count statements through the real preload with a fake
  `pg`, so they hold on any machine.
- Risk: the shared process helpers change `isolated-server.ts`; its existing tests guard the move.
- Risk: signal handlers leaking past `stop()`; the plan removes them and tests the server is gone after a disconnect.

Verdict: approved.
