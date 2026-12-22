---
change_id: observability-stack-header-escape
status: archived
---

# Plan: observability-stack-header-escape

## Phase 1: escaped header (TDD)
1. Test first: `error("save failed", { error: new TypeError("first\nerror orders: forged") })` prints no line equal
   to `error orders: forged`; the stack starts with the escaped header and keeps its frames.
2. `escapeStackHeader` in `writeConsole`. README "Logger", CHANGELOG.

## Progress
- [x] Phase 1: escaped header (test red on master; all 380 observability tests green after)
