# Implementation review: observability-pg-query-spans

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `scrubQueryText` drops a minus sign's meaning (`-5` becomes `-?`). | Accepted: the sign is not a value worth hiding and the text stays readable. |
| 2 | Suggestion | The summary takes the first `from/into/update/join` table; a CTE (`WITH ... SELECT`) is named `WITH <table>`. | Accepted: drizzle's reads rarely use CTEs; the full scrubbed text is on the span. |
| 3 | Suggestion | `isPgInstalled` resolves from `process.cwd()`; an app started from another folder would warn. | Accepted: Next.js and the deploy template start from the app folder; documented with the warning text. |

Plan drift: one kept instrumentation instance (`startPgInstrumentation`) instead of a list entry, recorded under
Decisions (auto); patch version instead of minor.
