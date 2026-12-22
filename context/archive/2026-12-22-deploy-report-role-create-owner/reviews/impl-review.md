# Implementation review: deploy-report-role-create-owner

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | Ownership of other object kinds (operators, collations, event triggers) is not listed. | Declined: creating them needs CREATE in a schema or superuser, both refused; the listed catalogs cover what an owner of app data could alter. |
| 2 | Suggestion | The CREATE message is long. | Accepted as is: it names the schema and the exact REVOKE. |

Plan drift: none.
