---
change_id: marketing-kit-checklist-on-the-axis
title: "marketing-kit: a checklist without a side sits on the frame's axis"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-qdnw8x
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent
A checklist (`style.list_layout: "checklist"`) given no `style.side` is centred on the frame's vertical axis, as a
stacked list without a side, a note and the captions are. Today it hugs the safe zone's left edge, so in an adopting
app's reel the card stands visibly left of the captions under it (7.8 % from the left edge, 24.8 % from the right).

## Context
RV-180 of an adopting app put every centred overlay on the frame's axis (`getCentredLeft`, `getCentredSpan`): the
platform safe zone is 60 px on the left and up to 150 px on the right, so the zone's middle is left of the frame's.
The checklist came later (0.47, "More overlay animations") and took the side-text box (`zone.left + margin`, the
whole room) for every checklist, side or none. The draft (`getChecklistEvents`) and the render (`addChecklist`) both
draw it from `getChecklistLayout`, so both are off by the same amount; the fix in the placement moves both.

## Constraints
- `style.side: "left"` and `"right"` keep their places; only a checklist without a side moves.
- The draft and the render keep drawing the same card (`tests/new-overlays-match-render.test.ts`).
- A checklist wider than the centred span is pushed inwards only as far as the safe zone needs (`getCentredLeft`),
  never refused for it.

## Decisions (auto)
- The centred checklist's `box` is its card (content width, `getCentredLeft`), so `getChecklistLayout` needs no frame;
  it carries `isCentred: true`, and the render's clip gets the `center` class (its card scales about its foot's
  middle, as a centred stack's does).
- A patch release (0.53.2): a visual fix of a default, no API change.

## Notes
- research: the findings above (placement in `placeSideText`, the shared `getChecklistLayout`, RV-180's helpers) are
  the whole research; no `research.md`.
- frame skipped: the owner's report and the measured box (7.8-75.2 %) settle the problem.

## Done
A checklist without `style.side` sits on the frame's axis in the draft and the render (`placeSideText` places its card
with `getCentredLeft`, `isCentred: true`, the render's clip `center`); sided checklists keep their edges. Locked by
`overlay-new-kinds.test.ts` (axis at 1080 and 540, left, right, wide pushed inwards, markup) and
`tests/new-overlays-match-render.test.ts` (the card's middle on the axis in both frames). Released as 0.53.2.
