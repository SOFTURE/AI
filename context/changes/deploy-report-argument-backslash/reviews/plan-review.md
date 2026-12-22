# Plan review: deploy-report-argument-backslash

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The argument check must run before stdin is read, so nothing reaches Postgres. | Accepted: it sits in the argument loop, before the file is read. |
| 2 | Suggestion | The message should say why, like the file's. | Accepted: it names psql meta-commands. |
