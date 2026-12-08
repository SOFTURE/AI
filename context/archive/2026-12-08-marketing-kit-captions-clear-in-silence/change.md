---
change_id: marketing-kit-captions-clear-in-silence
title: "marketing-kit: a caption card never stays on screen through a silence"
status: archived
roadmap_item: null
issue: null
branch: claude/captions-clear-in-silence
created: 2026-12-08
updated: 2026-12-08
archived_at: 2026-12-08
---

## Intent
A caption card never joins words across a silence in the speech longer than a second, in every caption style, so a
film with a stretch without words between two spoken parts (a b-roll) shows no caption there, in the render and the
draft alike; a card leaves the screen at most about 0.5 s after its last word.

## Context
An adopting app's reel showed one caption card for a dozen seconds of b-roll without speech: the card held the last
words before the silent stretch and the first words after it. In 0.56.0:
- `captionChunks` (`highlight` and `ribbon`) breaks a card on punctuation and on `maxWords` only, never on a pause;
- `phraseChunks` (the plain style) breaks on a pause over 0.7 s, but not after a word that keeps with the next
  (`keepsWithNext`, e.g. a Polish preposition or a number);
- `balanceCaptionGroups` (`minWords` above 1) joins a short card to the one before it, or moves words between two
  cards, across any pause;
- `getCaptionSpans` shows a card from its first word to 0.35 s after its last, so a card with words on both sides of a
  silence covers the silence. The render and the draft both read these functions.

## Constraints
- Draft and render keep the same cards and spans (one shared code path).
- Continuous speech keeps today's cards: only a silence over a second changes anything.
- Tests fail without the fix.

## Decisions (auto)
- One threshold, `CAPTION_BREAK_SECONDS = 1` with `isCaptionBreak(previous, next)` (strictly more than a second
  between one word's end and the next word's start), applied in `captionChunks`, `phraseChunks` (over a kept word too)
  and `balanceCaptionGroups` (no join, no moved word, no first-card evening out across it). The plain style's 0.7 s
  pause stays as it is for words that do not keep with the next.
- `getCaptionSpans` is unchanged: its 0.35 s hold already ends a card within 0.5 s of its last word once a card never
  spans a silence.

## Notes
- research skipped: the findings (the three cutters and the spans) are in Context.
- frame skipped: a timing bug with a clear cause.

## Done
A silence over `CAPTION_BREAK_SECONDS` (1 s) between two words always ends a caption card in `captionChunks`,
`phraseChunks` and `balanceCaptionGroups`. Locked by `timeline.test.ts` (chunks and evening out across a silence, the
threshold's edge), `captions.test.ts` (a kept word before the silence, `minWords` across it, every style over a film
with 14 s without words: no card with words of both sides, none on screen in the silence, each ending within 0.5 s of
its last word) and `draft.test.ts` (the draft's ASS events end before the silence). 16 of the new tests fail on 0.56.0.
Released as marketing-kit 0.57.0.
