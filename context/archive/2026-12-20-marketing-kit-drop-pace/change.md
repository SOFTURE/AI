---
change_id: marketing-kit-drop-pace
title: "marketing-kit: a drop entrance takes its own pace (style.typing_speed)"
status: archived
roadmap_item: null
branch: claude/marketing-kit-drop-pace
created: 2026-12-20
updated: 2026-12-20
archived_at: 2026-12-20
---

## Intent
An adopting app's owner wants a title's letters to come in one after another more slowly than the drop entrance's
fixed pace (one letter every 0.067 s). The drop entrance (hook_title, keyword, end_word) takes a pace of its own, and
`readEdl` stops refusing `style.typing_speed` on it: the app stored such a cut and could no longer read it.

## Context
- `getDropLetterTimes` (draft) and `getDropTweens` (render) used the constants `DROP_LETTER_GAP` and
  `DROP_LETTER_SECONDS`; `validateOverlayKind` refused `typing_speed` unless `isTypedOverlay`.
- `OverlayLook.typing` means "types its text in" across the draft and the render; a drop pace there would switch the
  typed paths on, so the pace gets its own optional field.

## Scope
- `style.typing_speed` on a dropped overlay = letters a second; gap `1 / speed`, fall two gaps within 0.3 to 0.5 s;
  `fitDropSpeed` raises it so the last letter lands 0.5 s before the end; `dropSpeed` on the resolved overlay; the
  render and the draft follow it; schema text; CHANGELOG 0.72.0; deploy's peer range.
- Out of scope: a preset-level default drop pace (the app's own setting).

## Decisions (auto)
- Reuse `typing_speed` (same bounds, 4 to 40) instead of a new knob: one pace knob per overlay, the app's tool already
  carries it.
- Raise a too-slow pace to fit the overlay instead of refusing it: the owner asked for slower letters, never for
  missing ones; refusing would need the app to compute the drop's length.
- `dropSpeed` is optional and set only with an own pace, so every overlay without one resolves exactly as before.

## Notes
- research and frame skipped: three call sites of the drop timing and one schema rule, read in full while planning.
