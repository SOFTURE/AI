---
change_id: marketing-kit-text-ink
title: "marketing-kit: text drawn straight on the picture turns dark over a bright picture"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-l1ya9f
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
An adopting app's draft showed a hook title's place line ("Ha Long, Vietnam") in white over a white sky: unreadable.
Every text the kit draws straight on the picture, with no card or box of its own, is white with a soft dark shadow.
The kit should look at the picture under such a text while it shows and, when the picture there is bright, draw the
text dark instead, by itself, in the draft and in the render alike.

## Context
- Bare texts today: a `hook_title`'s place row when the title stands on highlight marks (`backdrop: "highlight"`,
  no card), an `end_word` (white, soft shadow), and the `phrase` caption style (white, shadow). Every other text sits
  on its own card, pill, mark or paper.
- Prepared clips are already the film's frame (`normalize.ts`), so a box in film pixels is the same box in the
  segment's clip, at clip second `segment.start + (t - segmentStart)`.

## Scope
- A measurement (`text-ink.ts`): for each bare text, its box and its span, a few small greyscale crops of the clip
  under it (ffmpeg), and a choice of ink: `light` (as today) unless the white text's contrast against the median of
  the picture is below 2.2:1 and dark ink reads better.
- The draft (`renderFootageDraft`) and the render (`renderFootage`) measure after the overlays resolve and draw each
  bare text in its ink: dark ink is near-black with a soft light shadow.
- An overlay with its own text colour (`colors.text`) keeps it (the caller chose it); a hook title's place row is
  measured always, since its colour is the title's, chosen for the marks, not for the picture.
- Segments with a split screen or panels are not measured (their picture is composed): light ink, as today.
- Logs one line per dark text (`text ink: ...`), and the result answers which texts went dark.
- Tests, README, CHANGELOG, minor release 0.77.0.

## Decisions (auto)
- Generic, no switch: the owner asked for it to happen by itself. Light stays the default; dark only where white fails.
- Threshold 2.2:1 against the median of the picture under the text (white with its shadow still reads a little over
  2:1; the median keeps a dark text off a mostly dark picture). The draft frame of the reported case confirms it.
- Camera framing and Ken Burns zooms are not modelled: the crop is the unzoomed clip under the box, padded by 10 %.
- Three samples per text (at 15 %, 50 % and 85 % of its span), 48 px wide crops: a few ms each.

## Notes
- frame skipped: the problem is a concrete, seen failure with an agreed outcome (owner's own words).
