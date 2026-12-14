# Plan review: jobs-queue-pools

Verdict: approve.
- Checked against the code: both claim loops compute room in one place, so capping it there covers worker and tick.
- No pool, no change: `orderQueuesForClaims` returns the given array without a read (tested with a failing handle).
- The outage tests read "database reachable again" exactly once; the order step must not call `outage.recover()` on
  rounds where it did not read (the claims report recovery).
