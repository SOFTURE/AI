# Plan review: jobs-idle-round-one-statement

Verdict: approved (auto).

- Equivalence holds: each of the four statements of `claimJobs` filters on `pending` with `run_at <= now` or
  `running` with `locked_until <= now`; the read uses the union, so a skipped queue is one where all four are no-ops.
- The read's clock is the round's; a job that becomes due between the read and the claim waits one poll, as a job
  that becomes due right after a claim does today.
- Pools: the loop still calls `countFreeClaims` before each claim, so a pool filled earlier in the round stops the
  rest; the order among contested queues is the same key (oldest due pending `run_at`).
- Finding (fixed in the plan): a queue with only ended leases has no pending `run_at`; it sorts last among its pool,
  as today's order puts a queue "with none" last.
- Statements: idle round 1 (0 when every queue is busy), independent of the number of queues; guarded at two sizes.
- `waitForJob` is bounded by `timeoutMs`; its reads per second fall to four once the step reaches 250 ms.
- No migration; both partial indexes serve the read.
