---
change_id: observability-stack-edge-cases
---

# Research: observability-stack-edge-cases

Sources: `foundation/observability/src/errors.ts` (`describeError`, `readAppFrames`), `src/logger.ts`
(`escapeStackHeader`), `tests/logger.test.ts`.

- `error.stack` is a writable own property; `describeError` passed any non-undefined value through, so `null`
  reached `stack.startsWith` and threw. `readAppFrames` had the same check.
- V8 formats `stack` on first read: once read, changing `message` leaves the old message after the new header.
