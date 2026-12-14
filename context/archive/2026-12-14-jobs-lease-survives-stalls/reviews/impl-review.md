# Implementation review: jobs-lease-survives-stalls

Verdict: approve. Diff matches the plan.
- Fencing unchanged: a late extension goes through `heartbeatJob` (`isHeld`: id, running, claim token); a re-claim
  changes the token, so a late beat after another claim reads `lost` and aborts (tested).
- Kept behaviour: the two existing abort tests (every heartbeat failed; heartbeat hangs) pass unchanged.
- Timer hygiene: one pending timer at a time (`schedule` clears the previous one); an answer after the attempt settled
  or after an abort changes nothing and logs nothing (tested); the timer is cleared when the run settles.
- Defaults: `shutdown` defaults to `wait` (module test updated for the parsed default); `heartbeatSeconds` is optional.
