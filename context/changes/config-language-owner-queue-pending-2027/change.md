---
change_id: config-language-owner-queue-pending-2027
title: "config: the language gate skips owner fields under owner_queue_pending (issue #2027)"
status: archived
roadmap_item: null
issue: 2027
branch: claude/project-thread-b32iwk
created: 2026-12-24
updated: 2026-12-24
archived_at: 2026-12-24
---

## Intent

Close [issue #2027](https://github.com/SOFTURE/AI/issues/2027): `softure-check-language` skips the owner fields of
`context/state.json` only under `owner_queue[]`. `context_state.py` of `@softure-ai/skills` also writes the owner
entries that wait for a release under `owner_queue_pending[]`, with the same fields in `chatLanguage`, so every commit
that stages a `state.json` with such an entry fails the pre-commit language job.

## Context

Labels: `bug`, `pkg: config`. The gate lives in `tools/config/src/language/owner-fields.ts` (#1590, #1653).

## Constraints

- Owner fields of every owner queue in `context/state.json` are skipped: `owner_queue`, `owner_queue_pending` and any
  later top-level `owner_queue*` array that `context_state.py` writes with the same entry shape.
- Every other key and every other file stays checked.

## Notes

- Research: kept short in research.md; framing skipped, the issue names the cause, the place and the fix.
- Archived 2026-12-24: the gate skips the owner fields of every owner queue in `context/state.json`, with tests,
  README and CHANGELOG under Unreleased.

## Done
`softure-check-language` skips the owner fields of `owner_queue_pending[]` (and any later top-level `owner_queue*`
array) in `context/state.json`, so an owner entry waiting for a release in `chatLanguage` no longer blocks a commit.
Other keys stay checked. Tests, README, CHANGELOG under `## Unreleased`; ships in `@softure-ai/config` 0.3.1.
