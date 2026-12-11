# Plan review: files-adaptive-upload-concurrency

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Critical | Lanes that give way could all leave while chunks wait, and the send would answer ok with chunks unsent. | Accepted: the last lane never gives way (the count is checked against the limit, which is at least one); test (b). |
| 2 | Warning | Halving on every cut of one congestion would drop six lanes to one at once. | Accepted: one halving per round; test (a) checks 8 -> 4 -> 2. |
