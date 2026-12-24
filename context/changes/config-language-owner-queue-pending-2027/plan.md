---
change_id: config-language-owner-queue-pending-2027
status: archived
---

# Plan: owner fields under owner_queue_pending pass the language gate (issue #2027)

Input: change.md, research.md. Complexity: small (one function, its tests, docs).

## Phase 1: read every owner queue (TDD)

Files: `tools/config/src/language/owner-fields.ts`, `tools/config/tests/pl/owner-fields.test.ts`.

- Red tests first: a `state.json` with a Polish entry under `owner_queue_pending` passes; a Polish entry under a
  later `owner_queue_*` array passes; a Polish value under another top-level key (`queued`) and an unknown key inside
  a pending entry still fail.
- `readOwnerFieldValues()` collects the owner fields of every top-level `owner_queue*` key of `state.json`.

## Phase 2: docs

`tools/config/README.md` (owner fields paragraph), `tools/config/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Prefix match (`owner_queue*`) instead of a fixed list, per the issue's "and any later queue".
- Release `@softure-ai/config` 0.3.1 (patch, a bug fix).

## Progress

- [x] Phase 1: read every owner queue, afb110e
- [x] Phase 2: README and CHANGELOG, afb110e (same commit)
- [x] Implementation review: approved
