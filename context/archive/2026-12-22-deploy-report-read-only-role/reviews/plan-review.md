# Plan review: deploy-report-read-only-role

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The report now changes grants (catalog writes) before reading. | Accepted: grants only add SELECT/USAGE to the report role; README and header say so; app data stays untouched. |
| 2 | Warning | Refusing every backslash rejects valid SQL such as `E'\n'` or a regex class. | Accepted (D2): the message names the reason; the alternatives are plain SQL. |
| 3 | Warning | A function owned by a writing role and declared SECURITY DEFINER could still write when called. | Accepted: such functions are the app's own design; out of scope, noted in the README as a limit. |
| 4 | Suggestion | Apps that set `--report-role` to their app role get a refused report after regenerating. | Accepted: the CHANGELOG says to drop the flag or name a new role; the error names the role. |
