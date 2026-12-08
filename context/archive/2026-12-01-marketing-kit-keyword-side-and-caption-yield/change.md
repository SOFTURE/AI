---
change_id: marketing-kit-keyword-side-and-caption-yield
title: "marketing-kit: a keyword at the side and captions that give way to an overlay"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-keyword-side-and-caption-yield
created: 2026-12-01
updated: 2026-12-08
archived_at: 2026-12-08
---

## Intent

An adopting app edits to-camera reels where the face fills the top of the frame and the captions sit low. A keyword
card placed in the room between them lands on the face (`middle`) or runs into the captions (`bottom`). The kit gets
two ways out: a narrow column beside the face for a keyword (`position: "side"`), and an overlay that asks the
captions to give way while it shows (`captions_yield: true`).

## Context

- `placeSideText` (`overlays.ts`) gives a keyword the whole safe width of the room above the captions
  (`getTextRegion`), at `top`, `middle` or `bottom`; every overlay is placed off the caption band (`getCaptionBand`).
- The render draws captions as `.caption` clips (`compose.ts`), the draft as ASS events (`draft.ts`).

## Constraints

- An EDL without the new position and field resolves, renders and drafts exactly as in 0.49.0.
- The side column's text is wrapped and shrunk in the measured fonts the layout already uses; a keyword too long for
  it is refused, never drawn too small.
- Package-level tests for every new rule; no network, no paid provider.

## Notes

- Requested by an adopting app's roadmap item (a keyword card finds free room).

Archived 2026-12-08: delivered in @softure-ai/marketing-kit@0.50.0; the folder had been left open after the release and is closed here.
