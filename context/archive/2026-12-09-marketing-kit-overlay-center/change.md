---
change_id: marketing-kit-overlay-center
title: "marketing-kit: every overlay placed on a point of the frame (style.center)"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-overlay-center
created: 2026-12-09
updated: 2026-12-09
archived_at: 2026-12-09
---

## Intent
An editor (often an agent) places any overlay where the shot needs it by giving the point of the frame its card is
centred on, instead of choosing only from each kind's fixed places (`position`, `side`). Usually centred, sometimes
elsewhere; the editor decides per film.

## Context
- An adopting app's owner asked that every animation take coordinates the agent sets.
- Overlays are placed by `placeOverlay` (`footage/overlays.ts`) into a resolved overlay whose geometry is its `box`
  (a list also its `chips` and `chipAxis`, a shrink its `rect`); the render (`overlay-html.ts`) and the draft
  (`draft-overlays.ts`) both draw from that geometry.
- Arrow, highlight, sticker and object box already sit on an `anchor` in px of the frame.

## Constraints
- Without `style.center` every overlay is placed exactly as before.
- Draft and render agree.
- Cards stay inside the platform safe zone and off the caption rows (unless `captions_yield`).

## Decisions (auto)
- `style.center: { x, y }` in px of the film's frame, like `anchor`; the card's middle lands on it.
- Applied after the kind's own placement by translating the resolved geometry (`moveOverlayTo`), so every kind's
  layout, wrapping and size stay as they are.
- Clamped into the safe zone (not refused), like `getCentredLeft`; refused on the caption rows with a message that
  names `captions_yield`.
- Taken by every drawn card and the shrink's window; refused on punch_in and the anchored kinds; refused with
  `position`. `side` and `align` stay allowed (they decide how the text sits in its card).
- Minor release 0.60.0 (0.59.0 went to the lower third on the axis).

## Notes
- research skipped: the placement path was read directly (Context); one new knob on an existing pipeline.
- frame skipped: the owner's request names the solution and it is the cheapest generic one.

## Done
`style.center { x, y }` centres any drawn overlay's card, or a shrink's window, on a point of the frame; kept in the
safe zone, refused on the caption rows unless `captions_yield`, render and draft moved alike (`moveOverlayTo`). Locked
by 12 tests in `overlay-center.test.ts`; PR CI green (SOFTURE/AI#1709). Released as marketing-kit 0.60.0.
