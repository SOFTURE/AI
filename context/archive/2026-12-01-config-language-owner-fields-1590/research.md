---
change_id: config-language-owner-fields-1590
---

# Research

## Where the owner fields live (`@softure-ai/skills` 0.43.0)

- WORKFLOW §12.1.1: owner entries carry sub-items under their checkbox, prose in `chatLanguage`:
  `- title:`, `- kind:`, `- why:`, `- what:`, `- steps:` (a nested numbered list), `- done:` / `- yes:`, `- no:`,
  `- later:`, `- refs:`, `- origin:`.
- `context_state.py` (`list_blocks`, `OWNER_FIELD_RE`): a field is an indented `- <key>:` line under an item head;
  it goes on in lines indented deeper than its bullet; a blank line, heading or other line ends the item.
- Owner entries are read under `## Owner decisions and checks` and `## Before the next release` (roadmaps, live,
  queued, later and archived), and a change's `## Roadmap handoff` lines `- **Owner step:**` / `- **Owner check:**`
  take the same sub-items (`wt-roadmap.py done` copies them to the roadmap).
- `context/state.json` (`json.dumps(indent=2, ensure_ascii=False)`): `owner_queue[]` carries `title`, `why`,
  `what`, `steps[]`, `answers{done,yes,no,later}`, `refs[]{label,path}`, `origin`; `text` is the checkbox line.
- `context/workflow.json`: `routines.packageUpdates.hold[]` and `ownerSteps[]` entries take `title`, `why`,
  `steps`, `answers` and `refs` keys.

## The gate

`tools/config/src/language/index.ts` `findPolishText(path, text)` checks every line (Markdown: code spans skipped by
the word check, `<!-- language: xx -->` regions skipped). Nothing knows about sections or JSON structure.

## Options

1. Skip owner-field lines structurally (Markdown sections + JSON paths). Precise, matches the issue's first proposal.
2. Change the block to English owner fields. Out of this repository (SOFTURE/SKILLS) and against the aggregator's
   reader, who reads neither the roadmap nor the artifact language.
3. Ask apps to wrap the fields in `<!-- language: pl -->` markers. Does not reach `state.json`, which a script writes.

Chosen: 1.
