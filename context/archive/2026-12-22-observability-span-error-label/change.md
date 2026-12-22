---
change_id: observability-span-error-label
title: "observability: label mode keeps error messages out of other libraries' spans"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Second review round of issue #1876 (second of two observability changes). `errorDetails: "label"` promises that no
error message is recorded, but it only applied to the logger: Next.js records a failed render's exception (with its
message) on its route span and copies the message into the span status, and those spans were exported as written.
In label mode, errors recorded on any span must follow the same rule as logged errors. Folded in: the console line's
`error=` text escapes line breaks like the message does.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.

## Decisions (auto)
- A `SpanErrorDetailsProcessor` in the exporting processor chain wraps each span's `recordException` and `setStatus`
  in `onStart` while label mode is on (read at span start through `readErrorDetails`, so `configureLogging` counts).
  An exception is recorded as `describeError(..., "label")`; an `ERROR` status gets the label of the last `Error`
  recorded on the span, or no message.
- Query spans (scope `@opentelemetry/instrumentation-pg`) are left alone: they already carry only the SQLSTATE.
- `full` mode changes nothing: the owner of an app in full mode accepted messages in its telemetry.
- Released as a patch with the first second-round change.
