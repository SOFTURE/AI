---
change_id: observability-stack-header-escape
---

# Research: observability-stack-header-escape

Sources: `foundation/observability/src/logger.ts` (`writeConsole`, `escapeLineBreaks`), `tests/logger.test.ts`.

- `writeConsole` prints `exception.stacktrace` as a second console call; in `full` mode it is `error.stack`, whose
  header is `${name}: ${message}` followed by V8 frame lines starting with whitespace and `at `.
- In `label` mode the stack holds only app frames, without the message line.
