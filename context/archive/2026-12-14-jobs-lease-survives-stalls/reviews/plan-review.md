# Plan review: jobs-lease-survives-stalls

Verdict: approve.
- Checked against the code: `heartbeatJob`'s fence (`isHeld`) ignores `locked_until`, so a late extension is safe
  exactly while no other claim took the job; `claimDue` changes the token on re-claim. Option 2 relies on nothing else.
- The two existing abort tests (every heartbeat failed; heartbeat hangs) still describe the kept behaviour; the plan
  keeps them unchanged.
- `heartbeatSeconds ≤ leaseSeconds / 2` keeps at least one missed beat inside a lease.
