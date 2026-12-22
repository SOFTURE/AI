# Implementation review: analytics-funnel-rate-limit-log

Verdict: approve. The diff matches the plan. A drop logs through `warnDropOncePerMinute`, which keeps the
last log time on the step's bucket, so a sustained flood writes one line per step a minute; the line names
the step and the limit and nothing from the request. The README states that a flood loses real counts of
that step too. CHANGELOG 0.4.1 and the version bump are in place.
