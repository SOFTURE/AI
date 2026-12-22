# Implementation review: deploy-report-read-only-role

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The role step's DO block runs on every report and adds grants for new schemas and tables. | Accepted (plan D3): SELECT and USAGE only, idempotent, and the README says so. |
| 2 | Warning | An existing deploy.sh keeps reading as the app role until the app takes the new template. | Accepted: deploy.sh is generated once per app; the CHANGELOG's migration note says to take it with `init --force`. |
| 3 | Suggestion | The write check could also cover CREATE on schemas. | Declined: on Postgres 13 and 14 every role may create in `public`, which would refuse every report there; app data stays protected by the table check. |
| 4 | Suggestion | The heredoc lives inside deploy.sh, so the real-Postgres test reads it from the template. | Accepted: one source for both; `tests/report-role-sql.ts` fails with a named error when the heredoc is missing. |

Plan drift: none.
