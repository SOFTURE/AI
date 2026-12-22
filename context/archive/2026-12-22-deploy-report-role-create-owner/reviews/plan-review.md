# Plan review: deploy-report-role-create-owner

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Apps on Postgres 13/14 that never revoked PUBLIC's CREATE get a refused report after the update. | Accepted: the message names the one REVOKE; the CHANGELOG says so. |
| 2 | Warning | Tests that set PUBLIC CREATE on `public` must restore it, or later tests in the same database fail. | Accepted: each test runs in its own database, dropped afterwards. |
