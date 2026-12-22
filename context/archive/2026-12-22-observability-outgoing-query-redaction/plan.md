---
change_id: observability-outgoing-query-redaction
status: archived
---

# Plan: observability-outgoing-query-redaction

Input: change.md, research.md. Complexity: small.

## Phase 1: client spans without the query (TDD)
Files: `tests/start.test.ts`, `src/node/stable-http-attributes.ts`.
1. Test first: inside a span, `fetch` and `node:http` requests with `?api_key=...`; the exported traces carry the
   app URL path and `REDACTED`, never either secret.
2. `redactClientQuery` in `onEnding` for `CLIENT` spans.

## Phase 2: docs
README, CHANGELOG `## Unreleased`.

## Progress
- [x] Phase 1: client spans without the query (test red on master: the secret was exported; green after)
- [x] Phase 2: docs (README, CHANGELOG)
