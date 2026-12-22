# Plan review: deploy-report-role-write-check

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `has_table_privilege(..., 'MAINTAIN')` fails before Postgres 17. | Accepted: guarded by a CASE on `server_version_num`, which evaluates the branch only when true. |
| 2 | Warning | Refusing any membership could refuse a role an owner set up with read-only memberships (pg_read_all_data). | Accepted: the default role has none; the message says the role must only read, and a role of its own is the documented path. |
| 3 | Suggestion | The test should also show the default role still passes after the stricter check. | Accepted: the existing read test runs on the same SQL. |
