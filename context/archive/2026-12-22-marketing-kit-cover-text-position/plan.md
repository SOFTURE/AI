# Plan: marketing-kit-cover-text-position

## Approach
One phase, tests first. Replace the per-layout region with a placement record (region, anchor, scrim), add the four
positions, thread `textPosition` through the schema, the text check and the result.

## Phases
### Phase 1: text positions
- Tests first (`tests/og/photo-cover.test.ts`, "the text position"): the four positions listed; `top` in the band's
  top quarter with its head 40 to 70 px under the band's top; `upper` head at rows 487 to 515; `middle` centred in the
  middle third; positions ordered top-down; `lower` byte for byte as no position; the photo rows below `top`'s scrim
  equal the bare photo's; a scrim stripe around `upper`/`middle` with top and foot untouched; `title-bottom` and `pill`
  move too; no position answered for `title-center` and `photo`; refused on `title-top`, `title-center`, `photo`;
  too-long text refused naming "upper half" and "upper two thirds"; an unknown position refused; the half-size cover
  places `upper` at half the rows.
- `photo-cover.ts`: `PHOTO_COVER_TEXT_POSITIONS`, `PhotoCoverTextPosition`, `TextPlacement`, `LAYOUT_PLACEMENTS`,
  `POSITION_PLACEMENTS`, region "upper two thirds", `textPosition` input and result. Exports from `og/index.ts` and
  the root.
- README section, CHANGELOG, version bump.
- Done when: the photo-cover tests, typecheck, lint and build pass.

## Progress
- [x] Phase 1: text positions (photo-cover.test.ts first: 16 new cases, 89 passed; typecheck, eslint, language gate green)
