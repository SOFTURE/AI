---
change_id: marketing-kit-lower-third-on-the-axis
title: "marketing-kit: a lower third without a side sits on the frame's axis"
status: archived
roadmap_item: null
issue: null
branch: claude/lower-third-on-the-axis
created: 2026-12-09
updated: 2026-12-09
archived_at: 2026-12-09
---

## Intent
A `lower_third` given no `style.side` is centred on the frame's vertical axis, as the captions, a stacked list, a
note and a checklist without a side are. Today it hugs the safe zone's left edge, so in an adopting app's reel a place
label ("Train Street, Hanoi", `position: top`) stands visibly left of the frame's middle; the owner asked for it centred.

## Context
`placeSideText` gives a lower third the side-text box (`zone.left + margin`, the whole room) and the side `left` when
none is set. The render (`addSideText`, `.ov` flex box) and the draft (`getSideTextEvents`,
`getLaidOutSideTextEvents`, both through `getSideTextLayout` / `getSideTextCard`) draw its card at that box's left.
RV-180 of an adopting app added `getCentredSpan` for overlays centred on the frame's axis; a keyword with
`style.align: "center"` already uses it with `isCentred: true`.

## Constraints
- `style.side: "left"` and `"right"` keep their places; only a lower third without a side moves.
- The draft and the render keep drawing the same card (`tests/draft-matches-render.test.ts`,
  `tests/draft-cards-match-render.test.ts`).
- The lower third's text stays on the left of its card after its dot (a wrapped one keeps its lines' starts).

## Decisions (auto)
- The centred lower third's `box` is the centred span (`getCentredSpan`), with `isCentred: true`, as a keyword with
  `align: "center"`; its card is centred in the box, its text starts after the dot inside the card. The render's clip
  gets the `center` class (`.ov.center` centres the card; the card scales about its foot's middle).
- A minor release (0.59.0): the default place of a kind changes for every adopting app.

## Notes
- research: the findings above (placement in `placeSideText`, the shared `getSideTextLayout`/`getSideTextCard`, the
  render's `.ov.center`) are the whole research; no `research.md`.
- frame skipped: the owner's screenshot and the measured box settle the problem.

## Done
A lower third without `style.side` sits on the frame's axis in the draft and the render (`placeSideText` gives it the
centred span with `isCentred: true`; `getSideTextLayout` and `getSideTextCard` centre its card, its dot and text on the
card's left; the render's clip `center`); sided lower thirds keep their edges. Locked by
`overlay-lower-third-axis.test.ts` (axis at 1080 and 540, wrapped, default bottom, left, right, markup, both draft
paths) and `tests/draft-cards-match-render.test.ts` (the card's middle on the axis in both frames). Released as 0.59.0.
