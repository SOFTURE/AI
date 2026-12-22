---
change_id: observability-stack-edge-cases
status: archived
---

# Plan: observability-stack-edge-cases

## Phase 1: safe stacks (TDD)
1. Tests first: a stack read and then the message cut prints no forged line and one escaped stack line; an error with
   `stack = null` logs in full and label mode without throwing.
2. String checks in `describeError` and `readAppFrames`; frames-only check after the header in `escapeStackHeader` and
   `readAppFrames`. CHANGELOG under 0.8.20.

## Progress
- [x] Phase 1: safe stacks (both tests red on master; 385 observability tests green after)
