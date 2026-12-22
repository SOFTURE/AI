# Plan review: deploy-report-role-ownership-oid

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A test database owned by the role must be dropped before the role in cleanup. | Accepted: the test drops its extra database itself before the shared cleanup drops the role. |
| 2 | Suggestion | The mixed-case role name needs quoting in the test's SQL. | Accepted: the test quotes it with double quotes. |
