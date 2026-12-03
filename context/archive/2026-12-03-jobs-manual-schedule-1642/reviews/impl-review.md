# Implementation review: jobs-manual-schedule-1642

Verdict: approve. `manual: true` is a third schedule kind, and every place that branches on the kind handles it:
`getScheduleSlot` (null, with an overload that keeps `Date` for a period or local-time schedule, so existing callers
compile unchanged), `enqueueDueSchedules` and the worker round (which also serves the Workers tick) skip the null slot,
`enqueueScheduledRun` refuses the kind as a bug, `getLateness` gives no period and never late, and the panel row says
"Runs only on demand" without the misleading "No worker has run this schedule yet". The trap the plan named is closed:
`runScheduleNow` upserts the on-demand schedule's `jobs.schedules` row in the transaction of a new enqueue, so
successes, failures and the health hook work (tested: failing, then healthy, never late after 30 days), and periodic
schedules never touch that path. The option schema refuses `manual` with `every`, `at`, `timeZone` or the calendar
filters and refuses `manual: false`. Tests cover the worker at start, `runDueJobs`, the tick, the join and follow-up
rules, the state and the panel; the two changed option messages are updated. README, CHANGELOG `Unreleased` (with the
`null` widening in its migrate line) describe the same behaviour. No findings.
