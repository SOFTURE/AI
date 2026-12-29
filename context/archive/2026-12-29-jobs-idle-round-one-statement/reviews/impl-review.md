# Implementation review: jobs-idle-round-one-statement

Verdict: approved (auto).

- Matches the plan: `listClaimableQueues` replaces `orderQueuesForClaims` in the loop and the tick; `waitForJob`;
  `waitMs` on the event and the success line.
- Correctness: the read's predicate is the union of the four claim statements' filters, so a skipped queue is a
  no-op; the loop still checks `countFreeClaims` before each claim. The aggregate's timestamp is read as a `Date` or
  a string (node-postgres and PGlite differ for a raw expression).
- Changed on purpose and in the changelog: a round whose read fails logs `could not claim jobs` once without a
  `queue` field; a failure that is not an outage no longer tries each queue in that round (it would fail the same
  way) and tries again next round.
- Statements: idle round 1, guarded at two sizes in two tests; `waitForJob` bounded by its growing step.
- Finding (fixed): the manifest and the module's version string were left at 0.1.28; `tests/module.test.ts` caught it.
- No migration, no schema change; README and CHANGELOG updated.
