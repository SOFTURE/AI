---
change_id: observability-next-fetch-span-name
status: archived
---

# Plan: observability-next-fetch-span-name

Input: change.md, research.md. Complexity: small.

## Phase 1: name without the query (TDD)
1. Test first: a client span `fetch GET https://api.example/orders?api_key=SECRET` with `url.full` and
   `next.span_name`; exported name and attributes keep the path, never the query.
2. `redactClientQuery` also rewrites the name and `next.span_name`.

## Phase 2: docs
README "Incoming requests", CHANGELOG `## Unreleased`.

## Progress
- [x] Phase 1: name without the query (test red on master: the name kept the query; green after)
- [x] Phase 2: docs (README, CHANGELOG)
