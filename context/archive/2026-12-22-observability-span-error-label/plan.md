---
change_id: observability-span-error-label
status: archived
---

# Plan: observability-span-error-label

Input: change.md, research.md. Complexity: small.

## Phase 1: label mode on spans (TDD)
Files: `tests/span-error-details.test.ts`, `tests/start.test.ts`, `src/node/span-error-details.ts`, `src/logger.ts`,
`src/node/start.ts`.
1. Tests first: label mode, an Error and a string recorded and a message in the status: no secret in status or events,
   status is the label; status without a recorded error has no message; a query span keeps its code status; full mode
   is unchanged; through `startObservability({ errorDetails: "label" })` the OTLP body lacks the message.
2. Processor, `readErrorDetails`, installed before the batch processor.

## Phase 2: console error text
Test first: an error message with a line break is escaped after `error=`; then `escapeLineBreaks` on it.

## Phase 3: docs
README "Errors and personal data", CHANGELOG `## Unreleased`.

## Progress
- [x] Phase 1: label mode on spans (start test red without the processor; unit tests green)
- [x] Phase 2: console error text (test red on master; green after)
- [x] Phase 3: docs (README, CHANGELOG)
