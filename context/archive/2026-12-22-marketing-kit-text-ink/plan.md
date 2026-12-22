# Plan: marketing-kit-text-ink

## Approach
Two phases, tests first. The measurement is a pure choice over grey pixels plus an injectable frame reader, so the
decision and the mapping are unit-tested without ffmpeg; one test reads a real crop with ffmpeg where it is present.

## Phases
### Phase 1: measure and choose the ink
- Tests first (`text-ink.test.ts`): `chooseTextInk` light on a dark and on a mid picture, dark on a white sky, dark when
  a quarter of a dark picture is bright sky (75th percentile); `getBareTextAreas` lists the highlight hook's place row,
  an end word without its own colour, phrase caption chunks, and nothing for carded kinds or a hook with a card;
  `measureTextInks` maps film seconds to clip seconds across segments, skips split and panel segments, keeps light on a
  failed read and logs; with ffmpeg, a white frame reads as dark ink.
- `text-ink.ts`: `TextInk`, `chooseTextInk`, `getBareTextAreas`, `measureTextInks`, `readGreyCrop` (ffmpeg),
  `DARK_INK`. Exported from the package index.
- Done when: the new tests, typecheck and lint pass.

### Phase 2: draw in the ink (draft and render)
- Tests first: render HTML gives the place row and end word `color:#111` with the light shadow when dark, unchanged
  when light; compose gives `class="phrase dark"`; the draft writes the dark colour tags on the place row, end word and
  phrase chunk.
- `ResolvedOverlay` gains `ink?: "dark"` (end word, and the hook's place row); `FootageComposeInput` and the draft
  captions input gain `captionInks`. `renderFootage` and `renderFootageDraft` measure and pass them; log lines.
- README section, CHANGELOG 0.77.0, version bump.
- Done when: the kit's tests, typecheck, lint and build pass.

## Progress
- [x] Phase 1: measure and choose the ink (ee68252; text-ink.test.ts first, 19 cases incl. a real ffmpeg crop of a white-over-black clip: dark up top, light below)
- [x] Phase 2: draw in the ink (draft and render) (ee68252; 25 text-ink tests; whole kit 2382 passed, 191 skipped; typecheck, eslint, language gate green; draft frame before/after over a bright sky: /mnt/project-files/marketing-kit-text-ink/01-place-row-draft-before-after-1080-light.webp)
