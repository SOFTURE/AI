# Implementation review: analytics-funnel-rate-limit

Verdict: approve. The diff matches the plan. The allowance is taken in `countStep` only after the step and
its page are accepted, so ignored input never spends it, and before `recordFunnelStepQuietly`, so a
request past the limit costs no database work (the `isKnownChannel` lookup included). Buckets live in a
`WeakMap` keyed by the config and hold at most one entry per configured step; nothing about the visitor
is read for the key. A clock that moves back refills nothing. The answer over the limit is the counted
one, as for every other ignored input. README, header comment and CHANGELOG 0.4.0 describe the limit
and its per-instance bound.
