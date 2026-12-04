---
change_id: config-language-owner-entry-titles-1653
status: archived
---

# Plan: owner-entry titles and owner_queue[].text pass the language gate (issue #1653)

Input: change.md, research.md. Complexity: small (one module, its tests, docs).

## Phase 1: skip the entry head and `text` (TDD)

Files: `tools/config/src/language/owner-fields.ts`, `tools/config/tests/pl/owner-fields.test.ts`.

- Red tests first: a Polish checkbox title passes under `## Owner decisions and checks` and `## Before the next
  release` (open, and ticked with a `— done: #N` suffix); a Polish `- **Owner step:**` line passes under
  `## Roadmap handoff`; the same lines under `## Done` still fail; a `state.json` with a Polish `owner_queue[].text`
  passes while other keys still fail.
- `readOwnerFieldLine()` returns `true` for an `ITEM_HEAD` line in an owner section; `JSON_OWNER_FIELDS` gains `text`.

## Phase 2: docs

`tools/config/README.md` (owner fields paragraph), `tools/config/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- The `- **Owner step:**` / `- **Owner check:**` heads count too: they become the checkbox title (§12.1.1).
- Release `@softure-ai/config` 0.2.1 (patch, a bug fix).

## Progress

- [x] Phase 1: skip the entry head and `text`, e0fc6d0
- [x] Phase 2: README and CHANGELOG, 48f0c23
- [x] Implementation review: approved
