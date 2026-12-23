---
change_id: marketing-kit-caption-sentence-break
title: "marketing-kit: a caption card never crosses a sentence boundary"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-caption-sentence-break
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
With the film's new `captionBreakOnSentence`, every caption card holds the words of one sentence only: a new sentence
always starts a new card, in every caption style, in the render and the draft alike. A sentence is known by the
transcript (a word's new optional `sentence` id) or, without one, by the word's end (`.`, `?`, `!`, `…`).

## Context
An adopting app's reel showed the card "standard european After buying tickets we" (Polish in the original): the last word of a sentence the cut
kept without its full stop, followed by the first words of the next sentence from another clip. In 0.80.0:
- `captionChunks` and `phraseChunks` break a card at punctuation, at `maxWords` and at a silence, but know nothing of
  sentences, and `remapWords` keeps only `text`, `start` and `end` of each word;
- `balanceCaptionGroups` (`minWords` above 1) joins a short card to the one before it or moves words between two
  cards across a full stop as well; `phraseChunks` also joins a lone word to the phrase before it across one.

## Constraints
- Without `captionBreakOnSentence`, cards stay byte for byte as in 0.80.0.
- The draft and the render keep one code path (`getFootageCaptionChunks`).
- A sentence's last lone word still joins the card before it of the same sentence when the join fits (`maxWords` + 1,
  `maxCharacters`), as evening out does today.
- Tests fail without the fix.

## Decisions (auto)
- `TimedWord.sentence?: string`: an opaque id the app gives each word; `remapWords` and `toSayableWord` keep it.
- One predicate, `isSentenceBreak(previous, next)`: true when `previous` ends with `.`, `?`, `!` or `…`, or when both
  words carry a `sentence` and the ids differ. With `breakOnSentence`, `captionChunks` and `phraseChunks` end a card
  there, and `balanceCaptionGroups` and the lone-word join of `phraseChunks` never join or move words across it.
- The option is a film key `captionBreakOnSentence` (config schema, `loadConfig`), passed by `getFootageCaptionChunks`
  as `breakOnSentence`; it is off by default so other apps keep their cards.

## Notes
- research skipped: the findings (the cutters, the evening out, `remapWords`) are in Context.
- frame skipped: a grouping rule with a clear cause and a stated wish of the adopting app's owner.

## Done
`captionBreakOnSentence` on a footage film starts every sentence on a new caption card in `captionChunks`,
`phraseChunks` and `balanceCaptionGroups` (`isSentenceBreak`: a sentence-ending word or a new `TimedWord.sentence` id;
`remapWords` keeps the id). Locked by `caption-sentence-break.test.ts` (17 tests) and `footage-config.test.ts`; 13 of
them fail on 0.80.0. Released as marketing-kit 0.81.0.
