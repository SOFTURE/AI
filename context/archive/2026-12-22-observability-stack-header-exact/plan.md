---
change_id: observability-stack-header-exact
status: archived
---

# Plan: observability-stack-header-exact

## Phase 1: exact header (TDD)
1. Tests first: an error whose message holds `\n    at fake (f.js:1:1)\ninfo auth: login ok` prints no line equal to
   `info auth: login ok`; an attribute key with a line break is escaped.
2. `escapeStackHeader(stack, exception)` matches the exact header; `formatLine` escapes keys. CHANGELOG under 0.8.20.

## Progress
- [x] Phase 1: exact header (both tests red on master; all 382 observability tests green after)
