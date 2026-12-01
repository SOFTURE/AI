---
change_id: theme-notion-detail-row-tone
title: "theme-notion: DetailRow tone (issue #1577)"
status: archived
roadmap_item: null
issue: 1577
branch: claude/project-thread-b7jxqj
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
`DetailRow` takes an optional `tone`, so a `FoldRow` details table draws each value in its state colour (done green,
failed red, waiting orange, unknown grey) and reads at a glance like the row's result badges. Issue #1577
(`enhancement`, theme-notion).

## Context
theme-notion 0.44.0: `DetailRow { key, label, value }` has no tone; an adopting app wraps every value in
`<span className={TONE_TEXT[tone]}>` itself. `TONE_TEXT` and `Tone` already exist (`src/notion/tones.ts`), and
`Stats` marks a toned figure with `data-tone`.

## Scope
- `DetailRow.tone?: Tone`; `DetailTable` gives a toned value cell `TONE_TEXT[tone]` and `data-tone`, and links inside
  it take the cell's colour. A row without a tone renders unchanged.
- Unit tests, README (DetailTable section shows a toned row), CHANGELOG under `## 0.44.0`.
- The "NOTION · Design System" artifact gets the same behaviour (standing consent).
- Out of scope: tone on the label cell, `FoldRow` props (it passes `details` through unchanged).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- research skipped: the issue names the type, the prop, the class table and the attribute, and `Stats` is the
  existing pattern for `data-tone`.
- frame skipped: the problem is a named gap with a named fix.
- Archived 2026-12-01: `DetailRow tone` ships in theme-notion 0.44.0 with tests, README and CHANGELOG.

## Done
`DetailRow` takes `tone` (a `Tone`): `DetailTable`, and so a `FoldRow`'s opened table, draws a toned value in
`TONE_TEXT[tone]` with `data-tone` on its cell, links inside it in the same colour; a row without a tone renders
unchanged. Tests, README, CHANGELOG under `0.44.0`. Released in theme-notion 0.44.0.
