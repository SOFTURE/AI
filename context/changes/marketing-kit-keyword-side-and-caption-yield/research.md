# Research: marketing-kit-keyword-side-and-caption-yield

Survey of master at `763130b` (0.49.0).

- `overlays.ts`: `placeSideText` places a keyword, a lower third or a list in `getTextRegion` (the safe zone above the
  caption band, or below it when captions sit high) at `getPositionTop(region, position, height)`; the box spans the
  safe width and `getSideTextLayout` wraps the text in the measured fonts when the box is narrow.
  `OVERLAY_TITLE_SHRINK` already steps a title's size down before refusing.
- `getCaptionBand(input, overlay)` is the segment's caption box plus every caption range on screen with the overlay;
  no overlay can ask for it to be left out.
- `compose.ts`: one `.caption` clip per chunk; its entrance tweens the inner `.pill`/`.ribbon`, so the outer
  `.caption` opacity is free for a fade.
- `draft.ts` `buildFootageDraftCaptions`: caption `Dialogue` events per chunk, each inside its chunk's span; the
  overlays' events follow. Cutting a window out of the caption events is a text operation on their start and end.
- Schema: `OVERLAY_POSITIONS = top | middle | bottom`, `OVERLAY_POSITIONS_BY_KIND`.

Options taken: a side column for a keyword (45 % of the safe width, two lines, a shrink floor of 0.75 × `s`), and a
`captions_yield` field (placed without the caption band; render fades the caption layer, draft cuts the events).
A "one line of captions" variant was left out: hiding is one rule for every caption style.
