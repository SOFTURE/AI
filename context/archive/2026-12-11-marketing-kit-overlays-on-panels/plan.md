# Plan: marketing-kit-overlays-on-panels

## Approach
- `footage/overlay-schema.ts`: `panel` and `style.fit` with their kinds and refusals.
- `footage/overlays.ts`: `Placement.typeScale` (the film's type scale, apart from the frame a card is placed in);
  `findOverlayPanelBox` (the panel's window over the overlay's frames, from `getPanelsMotion`); `placeOnPanel` places
  in the panel's rectangle and shifts by its offset (`shiftOverlay`, shared with `moveOverlayTo`);
  `getFittedFontSize` and its use in the keyword and the place card.
- Exports, regenerated `schema/edl.schema.json`, README, CHANGELOG, version 0.63.0, `tools/deploy` range.

## Phases
### Phase 1: overlays on a panel and fitted titles (test-after)
- Tests: `footage/overlay-panel.test.ts`: every panel kind inside its panel's rectangle; top and bottom panels; centre
  read in the panel; the film's type size; a hidden panel, a step and an exit while it shows; no panels, a panel past
  the span, past the segment; a card too big for its panel names the panel; captions crossing a panel; fit on one line
  in a panel and in the zone, its cap, its exact size, its refusal; the schema's refusals.
- Done when: new tests pass, the marketing-kit footage suite, typecheck and lint pass.

## Progress
- [x] Phase 1: overlays on a panel and fitted titles (`npx vitest run tools/marketing-kit/src/footage` 1355 tests green
  with the 17 new ones; `tsc -p tools/marketing-kit` clean)
