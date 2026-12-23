# Plan: marketing-kit-caption-sentence-break

## Approach
Carry an optional sentence id on `TimedWord` through `remapWords` and `toSayableWord`, add `isSentenceBreak`, and give
`captionChunks`, `phraseChunks` and `balanceCaptionGroups` a `breakOnSentence` option that treats a sentence break like
a silence for joining and evening out and like punctuation for cutting. `getFootageCaptionChunks` passes the film's
`captionBreakOnSentence`.

## Phases
1. **Sentence breaks, test-first.** `caption-sentence-break.test.ts`: `isSentenceBreak` (each ending, differing ids,
   missing ids); `captionChunks` with `maxWords` 4, `minWords` 2 over three sentences of 5, 2 and 7 words gives
   `[5] | [2] | [4, 3]`, and the 5-word sentence gives `[4] | [1]`-free cards (`[3, 2]`) when `maxCharacters` refuses
   the join; a sentence change without punctuation (two clips) breaks a card; `balanceCaptionGroups` neither joins nor
   moves words across a sentence break, the first-group evening out included; `phraseChunks` does the same (its lone
   word join too); without the option every case keeps 0.80.0's cards; `remapWords` keeps `sentence`;
   `getFootageCaptionChunks` reads `captionBreakOnSentence`; the config accepts and passes the key; a fake draft's ASS
   events show no card with two sentences.
2. **Release.** README (film keys), CHANGELOG 0.81.0, version bump, deploy dev range.

## Done when
- New tests green and failing on 0.80.0; related suites unchanged; typecheck, ESLint, language gate, build, CI green;
  0.81.0 released.

## Progress
- [x] 1 Sentence breaks, test-first (17 tests in `caption-sentence-break.test.ts` + 1 config test; 13 fail on 0.80.0; related suites 364 passed)
- [x] 2 Release (README, CHANGELOG 0.81.0, version bump, deploy dev range; published by auto-release after the merge)
