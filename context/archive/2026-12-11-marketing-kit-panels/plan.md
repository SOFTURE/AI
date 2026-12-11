# Plan: marketing-kit-panels

## Approach
- `footage/panels.ts`: model and zod schema, `PANEL_LAYOUTS`/`PANEL_COUNTS`/`MAX_PANELS`, `getLayoutBoxes`,
  `getSplitBoxes`, `getPanelBoxes`, `scalePanelBox`, `findPanelsShapeProblems`, `getCoverCropFilters`,
  `buildPanelsFilters`, `countSegmentDecoders`.
- `edl.ts`: `panels` on a segment, `findPanelsProblems`, diff lines. `picture.ts` and `draft.ts`: one input per panel,
  the shared builder. `compose.ts`: panels need the picture. `split-screen.ts`: band heights from `getSplitBoxes`.
- Exports, regenerated `schema/edl.schema.json`, README and CHANGELOG, version 0.61.0, `tools/deploy` range.

## Phases
### Phase 1: panels (test-after)
- Tests: `footage/panels.test.ts`: schema; every layout's boxes at 1080x1920 (gap, corners); split bands equal the
  split screen's; own box and draft scaling; shape problems; decoder count; exact filters for colour, blur, radius and
  border; EDL checks and diffs; picture and draft inputs; every layout drawn by ffmpeg in the draft (half size) and the
  picture, compared frame by frame.
- Done when: new tests pass, the marketing-kit suite, typecheck and lint pass; a 30 s two-panel piece measured.

## Progress
- [x] Phase 1: panels (`npx vitest run tools/marketing-kit` green; typecheck and lint clean; measured 30 s 1080x1920:
  one shot 9.7 s / 279 MB, two panels 14.2 s / 344 MB, two panels with radius, border and blur 21.1 s / 388 MB)
