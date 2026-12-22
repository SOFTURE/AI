# Implementation review: deploy-report-role-write-check

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The MAINTAIN branch runs only on Postgres 17+, which the CI service (16) does not exercise. | Accepted: guarded by `server_version_num` in a CASE; the other branches are covered on 16. |
| 2 | Suggestion | Membership in a read-only predefined role (pg_read_all_data) is refused too. | Accepted (plan review 2): the created role needs none. |

Plan drift: none.
