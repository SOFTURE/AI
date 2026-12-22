# Plan review: backup-future-dated-key

Verdict: approve. The change narrows which listed key counts as newest and adds one refusal to verify; every copy
named by the deploy's own clock keeps being picked as before. Tests name the behaviour and assert exact keys. The
optional parameters keep the exported API source-compatible, so a patch release fits the `^0.1` ranges.
