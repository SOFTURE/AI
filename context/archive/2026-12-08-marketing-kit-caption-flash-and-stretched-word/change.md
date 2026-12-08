---
change_id: marketing-kit-caption-flash-and-stretched-word
title: "marketing-kit: no caption flash after a yielding overlay, no card held by a word timed through a silence"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-caption-flash-and-long-words
created: 2026-12-08
updated: 2026-12-08
archived_at: 2026-12-08
---

## Intent
Two caption faults an adopting app's owner saw on real drafts after 0.57.0 are gone, in the render and the draft
alike: a caption card no longer flashes up for a moment as an overlay it gives way to (`captions_yield`) leaves, and a
word the speech-to-text engine timed through a silence no longer holds its card over that silence.

## Context
- A hook keyword (0.2 to 2.7 s) with `captions_yield` covered the first card (about 0.07 to 2.83 s): the draft cut the
  card's events out of the window (`withholdCaptionEvents`) and the render faded `.caption` out and back in, so the
  card's last 0.13 to 0.3 s showed as a flash before the next card.
- A word ("Niesamowite.") was timed 43.0 to 46.76 s through train noise; its card stayed 3.8 s and, with the next word
  20 ms after the stretched end, no silence was seen (`CAPTION_BREAK_SECONDS`), so the card joined across it.
- Every caller (draft, render, the app's storyboard and draft-frame description) reads `getFootageCaptionChunks` and
  `getCaptionSpans`.

## Constraints
- Draft and render keep the same cards and spans.
- Speech said in its time keeps today's cards.
- Tests fail without the fix.

## Decisions (auto)
- `CAPTION_YIELD_MIN_SECONDS = 0.6` and `isCaptionLostToYield(span, windows)`: a card a yielding overlay touches and
  leaves less than 0.6 s of is not drawn (draft: no events; render: no element, no tweens). Dropping beats delaying
  the card: a delayed card would no longer match the words being said.
- `toSayableWord`: a word's caption end is capped at its start plus max(1 s, 0.15 s a letter); applied inside
  `getFootageCaptionChunks` so every caller agrees. The start is never moved (the lit word stays in time).

## Notes
- research skipped: the causes are measured on the owner's drafts (Context).
- frame skipped: two timing bugs with clear causes.

## Done
`isCaptionLostToYield` drops a card a yielding overlay leaves under 0.6 s of, in `buildFootageDraftCaptions` and
`composeFootage`; `getFootageCaptionChunks` caps each word as `toSayableWord` does. Locked by
`caption-flash-and-stretched-word.test.ts` (13 tests, 11 fail on 0.57.0): the rule's edges and overlapping windows,
the draft and the render without the flashed card and with it when it shows long enough, the stretched word's card
ending at 45.0 s and breaking before the next words in every style. Released as marketing-kit 0.58.0.
