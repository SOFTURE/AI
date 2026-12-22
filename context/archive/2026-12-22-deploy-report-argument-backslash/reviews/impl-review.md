# Implementation review: deploy-report-argument-backslash

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | The server message includes the refused argument, which the operator typed. | Accepted: it names what to fix; values never hold secrets (those use `--<key>-file` in `run`). |

Plan drift: none.
