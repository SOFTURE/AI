# Implementation review: jobs-enqueue-follow-up

Verdict: approved (auto).

- Matches the plan: option, follow-up key via `buildDedupKey`, unkeyed fallback, refusals, default unchanged.
- Correctness: a pending job is joined only when it has not started, so it runs after the caller's write; every other
  path writes a new pending job. A read/insert race repeats the round (insert conflict), bounded like `enqueueJob`.
- Statements: one read and one insert per call without a race.
- Tests are red-first and cover each branch; the default path has its own regression test.
- No migration, no schema change; README and CHANGELOG updated.
