---
change_id: observability-page-timings-body-cap
status: archived
---

# Plan: observability-page-timings-body-cap

Input: change.md, research.md. Complexity: small.

## Phase 1: capped read (TDD)
Files: `tests/page-timings-route.test.ts`, `src/next/page-timings-route.ts`.
1. Tests first: a 64 KB stream of 1 KB chunks without a length answers 413 after fewer than 20 chunks and is
   cancelled; a non-numeric length header reads the body like one without it (204 small, 413 over the cap).
2. `readCappedText` reads `request.body` with a running size and cancels past the cap; `readBody` ignores a
   non-finite declared length.

## Phase 2: docs
CHANGELOG `## Unreleased`.

## Progress
- [x] Phase 1: capped read (stream test red on master: all 64 chunks read; green after)
- [x] Phase 2: docs (CHANGELOG)
