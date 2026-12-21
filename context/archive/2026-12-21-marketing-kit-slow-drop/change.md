---
change_id: marketing-kit-slow-drop
title: "marketing-kit: a drop entrance goes down to one letter a second"
status: archived
roadmap_item: null
branch: claude/marketing-kit-slow-drop
created: 2026-12-21
updated: 2026-12-21
archived_at: 2026-12-21
---

## Intent
An adopting app's owner wants a title's letters to drop in across the whole stretch it stays on screen: seven letters
over about 3.3 s needs about 2.2 letters a second, below the drop pace's floor of 4 (shared with the typed entrance).
A drop entrance takes 1 to 40 letters a second; a typed entrance, a search bar and a note strip keep 4 to 40.

## Context
- `typing_speed` has one schema bound (`MIN_OVERLAY_TYPING_SPEED` 4) for every kind; `validateOverlayKind` already
  tells a typed overlay from a dropped one (`isTypedOverlay`, `isDroppedOverlay`).
- `fitDropSpeed` raises a pace that would not land the last letter 0.5 s before the end, so a slow pace never cuts
  letters off.

## Scope
- `MIN_OVERLAY_DROP_SPEED` 1 (exported); the schema bound is 1; `validateOverlayKind` refuses under 4 on anything but
  a drop; schema text; CHANGELOG 0.73.0; deploy's peer range; `schema/edl.schema.json` regenerated.
- Out of scope: the typed entrance's floor (typing one character a second reads as broken).

## Decisions (auto)
- A separate floor for the drop instead of lowering `MIN_OVERLAY_TYPING_SPEED`: the typed entrance keeps its bounds
  and its message names both.

## Notes
- research and frame skipped: one schema bound and one rule next to the drop pace of 0.72.0, read in full.
