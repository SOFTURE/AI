---
change_id: observability-pg-error-status
title: "observability: a failed query's span status names only its SQLSTATE"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Part of the package review in issue #1876 (first of three observability changes). A query span promises that bound
values are never recorded, yet a failed query's span status carried the server's raw error message, and PostgreSQL
messages can quote the value a query was given. The status must say only that a PostgreSQL error happened and its
SQLSTATE.

## Context
- `startPgInstrumentation` configures `@opentelemetry/instrumentation-pg` 0.80; on error it records an already
  sanitized exception (`PostgreSQL error of type '<name>' occurred (code: <SQLSTATE>)`) and then sets the status
  message to the raw `err.message`.

## Constraints
- Works for any tracer provider the instrumentation is given (tests, `startObservability`), so no extra span
  processor an app or a test must install.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.

## Decisions (auto)
- Fixed inside the instrumentation's `requestHook`: the query span's `setStatus` is wrapped so an `ERROR` status
  becomes `PostgreSQL error (code: <SQLSTATE>)`, the code read from the sanitized exception the instrumentation records
  first (five upper-case letters or digits only), else `UNKNOWN`. A span processor would have to be installed beside
  every provider.
- Released as a patch with the other two #1876 observability changes (a dependent asks `^0.8.2`).
