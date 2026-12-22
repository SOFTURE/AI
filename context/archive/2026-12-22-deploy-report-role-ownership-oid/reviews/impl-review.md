# Implementation review: deploy-report-role-ownership-oid

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | Objects owned by the bootstrap superuser have no `pg_shdepend` rows. | Accepted: that role is a superuser and is refused by the attribute check. |
| 2 | Suggestion | The test's `-c role=` option takes the name unquoted, unlike SQL. | Accepted: matches how a startup option sets the role; the test reads through the mixed-case role. |

Plan drift: none.
