---
change_id: marketing-kit-overlays-on-panels
title: "marketing-kit: an overlay sits on a panel, and a title fits one line across its room"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-overlays-on-panels
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
A panels span (0.61.0, 0.62.0) shows several clips at once, but an overlay can only be placed on the whole frame. An
editor wants a title or a keyword to sit on one panel (its top band, its middle), and a title that reads as one line
across that panel's width.

## Context
- An adopting app wires panels into its edits and needs the placement from the kit: the kit owns the drawing.
- `resolveEdlOverlays` places every overlay in the film's frame, inside the platform safe zone and clear of the
  caption band; the draft and the render draw the resolved boxes alike.

## Constraints
- Generic and off unless set: every overlay without `panel` or `style.fit` is placed exactly as before.
- The draft and the render draw the same overlay (one resolution in the film's frame).
- An overlay does not follow a moving panel: it is refused when its panel moves, hides or leaves while it shows.

## Decisions (auto)
- `EdlOverlay.panel` (0 to 2) on the room kinds only (keyword, lower third, list, place card, counter, note); the
  anchored kinds, the title band, a punch-in and a shrink are refused.
- The panel's rectangle is the room the overlay is placed in (its own frame for placement, the safe zone and the
  caption band cut to it), its type sized by the film's frame (`Placement.typeScale`), then moved by the panel's offset.
- `style.fit: "width"` on a keyword or a place card, in place of `size`, not at the `side`: the type size that sets
  the text on one line across its room, at most 1.5 times the kind's `l`, refused below 0.75 times its `s`.
- Minor release 0.63.0.

## Notes
- research and frame skipped here: the adopting app's change (`panels-in-reel-edits`) carries the research; this
  change implements the kit's part of it.

## Done
`EdlOverlay.panel` places a keyword, lower third, list, place card, counter or note inside one panel's rectangle
(`findOverlayPanelBox`, refused while the panel is hidden, moves or leaves, or past the segment), and `style.fit`
width sets a keyword's or a place card's text on one line across its room (`getFittedFontSize`). Locked by 17 tests in
`footage/overlay-panel.test.ts`; every other overlay is placed as before (footage suite green). Released as
marketing-kit 0.63.0.
