# Plan review: deploy-e2e-free-host-ports

Verdict: approve. The fix stays in the e2e harness (nothing shipped changes), keeps the e2e app identical to init's
output, and turns an intermittent bind failure into either a free port or an early error that names the holder.
Stopping processes is acceptable only because the runner is the job's own disposable VM; the plan guards pid 1 and
prefers stopping a unit to killing a process so a restarting service does not take the port back.
