---
change_id: config-language-owner-entry-titles-1653
---

# Research

## Facts

- `tools/config/src/language/owner-fields.ts`: `readOwnerFieldLine()` opens an item on an `ITEM_HEAD` line (a checkbox
  or `- **Owner step:**` / `- **Owner check:**`) and returns `false` for it, so the line itself is checked.
  `JSON_OWNER_FIELDS` lists `title`, `why`, `what`, `steps`, `answers`, `refs`, `origin`, not `text`.
- WORKFLOW §12.1.1 (`@softure-ai/skills`): "the checkbox line → `text`, and `title` when no `title:` is given": the
  title, prose in `chatLanguage`. A `## Roadmap handoff` `- **Owner step:** …` line takes the same sub-items and
  `wt-roadmap.py done` writes it as the entry's checkbox line, so it is the same title.
- `tools/config/tests/pl/owner-fields.test.ts` has a test "keeps checking the checkbox line of an owner entry" and one
  "keeps checking an entry's text and every other value"; both pin the behaviour the issue asks to change.

## Options

1. Skip the head line of an item in an owner section and `owner_queue[].text` (the issue's proposal).
2. Skip only when a `- title:` sub-item is missing: needs look-ahead, and the checkbox is the title either way.

Recommendation: option 1.
