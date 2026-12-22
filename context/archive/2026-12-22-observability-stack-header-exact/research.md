---
change_id: observability-stack-header-exact
---

# Research: observability-stack-header-exact

Sources: `foundation/observability/src/logger.ts` (`writeConsole`, `escapeStackHeader`, `formatLine`),
`src/errors.ts` (`readAppFrames`), `tests/logger.test.ts`.

- `escapeStackHeader` cut at the first `\n\s+at `; `new Error("x\n    at fake (f.js:1:1)\ninfo auth: login ok")`
  ends the header inside the message and prints the last line as is.
- In full mode `exception.type` and `exception.message` are the error's name and message, the same text V8 writes
  as the stack header. In label mode the stack holds only `at ...` lines picked after an exact header match.
- `formatLine` escaped values and the message but not attribute keys.
