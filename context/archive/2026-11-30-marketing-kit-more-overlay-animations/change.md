---
change_id: marketing-kit-more-overlay-animations
title: "marketing-kit: checklist, sticker, progress and object box overlays, a tilted punch-in, spacing per kind"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-more-overlay-animations
created: 2026-11-30
updated: 2026-12-08
archived_at: 2026-12-08
---

## Intent

An adopting app edits "what I pack" reels and wants more animations in its catalogue, drawn the same in the render and
the free draft: a checklist whose points are ticked as they are said, a sticker beside an object, a progress mark
("3/15" with a bar) in a corner, a box that follows a held object through its shot, and a punch-in with a light tilt.
The one global spacing between overlays keeps, for example, a punch-in from sitting next to a list, so the spacing
becomes settable per kind.

## Context

- The catalogue (`overlay-schema.ts`, 13 kinds) is resolved by `resolveEdlOverlays` (`overlays.ts`), drawn by the
  render as HTML and GSAP tweens (`overlay-html.ts`) and by the draft as ASS (`draft-overlays.ts`); a punch-in is the
  picture's zoom (`compose.ts`, `draft.ts`).
- The only density rule is `film.overlayMinSpacing` (`findTimingProblems`): every two counted overlays start at least
  that far apart.
- Overlays' entrances and a list's later points have sound moments (`sound-effects.ts`, 0.47.0).

## Constraints

- An EDL without the new kinds, fields and settings resolves, renders and drafts exactly as in 0.47.0.
- No bounce or overshoot (the kit's motion rule); every new drawing is the same shape in the render and the draft.
- Package-level tests for every new rule; no network, no paid provider.

## Notes

- Requested by an adopting app's roadmap item (more overlay animations, spacing per kind).

Archived 2026-12-08: delivered in @softure-ai/marketing-kit@0.49.0; the folder had been left open after the release and is closed here.
