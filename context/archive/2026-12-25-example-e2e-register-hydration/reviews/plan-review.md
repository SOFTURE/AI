# Plan review: example-e2e-register-hydration

Verdict: approve.

- The research replaces the issue's guess (cold compile) with evidence from the run: warm server, a several-second
  stall seen by both workers, and a 5 s `expect` as the only wait. The held-answer reproduction fails with the exact
  CI signature, so it is a fair red test.
- The fix waits for the settled state (the action's whole answer), not a longer timeout, as AGENTS.md asks; it
  covers every hand-written register submit of the file, not only the one that failed.
- D1 keeps the change out of a published package; D3 avoids the known `finished()` hang.
- The NEXT_REDIRECT finding belongs in its own issue, as planned.
