# Implementation review: files-archive-tier

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | A source copy whose delete fails is left behind with nothing naming it. | Accepted: logged with the file id; rare, and a later move overwrites the same key. |
| 2 | Suggestion | `settleLostRace` reads the row without the live filter. | Intended: a winner that already expired still names its copy; the prune removes it from that tier. |

Plan drift: none.
