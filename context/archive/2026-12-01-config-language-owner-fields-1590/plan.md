---
change_id: config-language-owner-fields-1590
status: archived
---

# Plan: owner fields in chatLanguage pass the language gate (issue #1590)

Input: change.md, research.md. Complexity: small (one module, its tests, docs).

## Phase 1: skip owner fields (TDD)

Files: `tools/config/src/language/owner-fields.ts` (new), `tools/config/src/language/index.ts`,
`tools/config/tests/pl/language.test.ts`.

- Red tests first: an owner entry with Polish `why`/`steps`/`done`/`no`/`later` under `## Owner decisions and
  checks`, `## Before the next release` and a handoff `- **Owner step:**` passes; the same sub-items under another
  section, a Polish checkbox line and a Polish line after a blank line still fail; state.json `owner_queue` owner
  fields pass while a Polish `text` fails; workflow.json `packageUpdates` entries likewise; broken JSON is checked in
  full.
- `findOwnerFieldLines(text)`: 0-based line numbers of owner-field sub-items and their deeper-indented continuation
  lines, inside the three sections, under an item head (a checkbox or a handoff owner line), with the same item rules
  as `context_state.py list_blocks`.
- `readOwnerFieldValues(path, text)`: the owner-field strings of `context/state.json` / `context/workflow.json`, or
  `null` for any other file or unparsable JSON.
- `findPolishText` skips those lines (the quote-marker state is still tracked) and blanks string literals whose
  decoded value is an owner-field value.

## Phase 2: docs

`tools/config/README.md` (language gate section), `tools/config/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- The block's rule stays; the gate follows it (research, option 1).
- The checkbox line stays checked: it is `text`, the line the queue's `id` hashes, and the example in §12.1.1 is in
  the artifact language. A `- title:` sub-item carries a title in `chatLanguage`.
- JSON values are matched by value, not by line position, so any formatting of the file works.
- Release as a minor of `@softure-ai/config` (0.2.0) only if no dependent range breaks; else patch.

## Progress

- [x] Phase 1: skip owner fields, de6b8b8
- [x] Phase 2: README and CHANGELOG, 695057c
- [x] Implementation review: approved (f3257e6)
