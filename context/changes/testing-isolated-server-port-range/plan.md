---
change_id: testing-isolated-server-port-range
status: in_progress
---

# Plan: isolated-server tests pick free ports outside the ephemeral range

Input: change.md. Complexity: trivial (one test helper).

## Phase 1: port helper

Files: `foundation/testing/tests/playwright-isolated-server.test.ts`. `freePortBase()` becomes async: it picks a base
in 20000-31996 and listens on base..base+3 on 127.0.0.1 to prove they are free, closing the probes before it returns;
a taken port retries with a new base (up to 50 tries). Every caller awaits it. Evidence: the file's tests pass, run
20 times in a loop, and the gates (typecheck, lint, language) pass.

## Progress

- [x] Phase 1: port helper (2cf5473; the file run 10 times with Chromium: 8 of 8 passed each run; eslint and tsc clean)
- [x] Implementation review
