# Research: marketing-kit-cover-text-position

- `src/og/photo-cover.ts`: `LAYOUT_REGIONS` (layout → "lower half" | "upper half" | "middle third") drives three
  places: `getBlockPlacement` (foot 120 px above the band's lower edge, head 120 px under its top, or centred in the
  middle third), `layOutText` (the drawn box must stay inside the region's rows, else the "does not fit the <region>"
  error) and `buildScrim` (rising from the bottom, falling from the top, or a stripe around the text).
- Every size scales with the band's width (`scale = band.width / 1080`), so a half-size preview places the text at
  half the rows.
- Tests: `tests/og/photo-cover.test.ts` checks each layout's region on a black photo, the scrim on a grey photo, the
  text box, and byte-equal photo rows outside the scrim; the same helpers serve the new cases.
- Consumers: one adopting app calls `renderPhotoCover` with `layout: "kicker-title"` and stores the layout; nothing
  else in this repository calls it.
