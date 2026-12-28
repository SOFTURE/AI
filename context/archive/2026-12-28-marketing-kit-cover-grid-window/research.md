# Research: marketing-kit-cover-grid-window

## How it works today
- `getCoverCrop` (`src/og/photo.ts`) scales the upright photo to cover the whole frame and shifts it towards the
  focus point. An upright 3:4 photo (4032×3024 turned) becomes 1440×1920: 180 px cut on each side, nothing vertically.
- The text keeps to the centre 4:5 band (`getCoverBand`, 1080×1350, rows 285 to 1635). `lower` (the default of
  `title-bottom`, `kicker-title`, `pill`) is anchored by its foot (`bottom: 405 + 120 px`), so the block's head moves
  with its height: a one-line title's kicker sits about 100 px lower than a two-line title's. `top` and `upper` are
  anchored by their head; `middle` is centred; `textOffsetPercent` is the caller's own row.
- The profile grids (Instagram since January 2025, TikTok) show the centre 3:4 of the 9:16 cover: rows 240 to 1680.
  The 4:5 band lies inside it, so the text is never cut; the photo is: whatever the photo has in its top and bottom
  eighth is not on the grid. The adopting app's published Ha Long cover: focus y 0.88, so the boat sits at row
  about 1690, outside the grid.
- Measured on the owner's grid screenshot (tile 305×407): kickers of top covers at the same row; kickers of low covers
  at 285 px (two-line titles) or about 309 px (one-line titles) of the tile; the view counter covers the tile's lowest
  about 12 % (rows from about 1510).

## What the change touches
- `src/og/cover-geometry.ts`: the grid window (`getCoverGridWindow`, `COVER_GRID_ASPECT`).
- `src/og/photo.ts`: `getGridCoverCrop` (fill the grid window, keep the focus point inside it, keep the whole frame
  covered when the photo allows).
- `src/og/photo-cover.ts`: `fit` option, the backdrop under a photo that does not reach the frame's edge (the same
  photo, frame-filled and blurred), the low anchor (fixed head row, moved up only for a block that does not fit).
- `src/og/index.ts`, `src/og/info.ts`, `src/index.ts`: exports. Tests in `tests/og/photo-cover.test.ts`; README,
  CHANGELOG, version; `tools/deploy/package.json` range.

## Risks
- Every cover drawn with the default changes (bytes, the photo's crop, the low text's row): a minor release.
- The blurred backdrop is drawn by resvg at the frame's size: a cost per cover, measured on Progress.
- People and focus checks read the crop; they get the new crop (`placePeopleOnCover` takes any `{x, y, scale}`).
