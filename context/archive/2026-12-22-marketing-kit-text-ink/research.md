# Research: marketing-kit-text-ink

## Where bare text is drawn
- Render HTML (`overlay-html.ts`): `.ov-place` inherits the card's `color` (`colors.foreground`); with
  `backdrop: "highlight"` the card is transparent (`.ov-card.hl`), so the place row stands on the picture.
  `.ov-endword` is `overlay.colors.text ?? #fff` with `text-shadow:0 3px 10px rgba(0,0,0,.45)`.
- Render captions (`compose.ts`): `.phrase{color:#fff;text-shadow:...}`, one `<p class="phrase">` per chunk.
- Draft (`draft-overlays.ts`): the place row is `OverlayPlain` text with `getTextTags` (foreground only with an own
  text colour); `getEndWordEvents` writes `\1c` white and a black `\4c` shadow. Draft captions (`draft.ts`): the phrase
  look is the `Caption` style, white with a translucent black outline and shadow; one `Dialogue` per chunk.

## Where frames can be read
- `renderFootage` and `renderFootageDraft` both resolve overlays with `resolveEdlOverlays` and hold `clipFiles`
  (clip id to prepared file). Prepared clips are the film's frame at 30 fps with a keyframe every 0.5 s, so a seek and
  one frame is cheap. Film second to clip second: `findSegmentAt` and `getSegmentStarts` (segment length = end - start).
- Caption boxes per chunk: `getFootageCaptionChunks`, `getCaptionSpans`, `getCaptionChunkLayouts`; a chunk's band is
  `captionMaxLines` lines of `CAPTION_LINE_HEIGHT` from the box's top or up from its `bottom`.

## Risks
- ffmpeg cost: three seeks per text; a reel of 30 phrase chunks is ~100 tiny decodes. Bounded concurrency (4).
- A failed sample (missing file) must not fail the film: light ink and a log line.
