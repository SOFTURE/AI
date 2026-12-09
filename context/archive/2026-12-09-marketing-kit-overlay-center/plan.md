# Plan: marketing-kit-overlay-center

## Approach
- `footage/overlay-schema.ts`: `EdlOverlayPoint`, `style.center` (zod strict `{ x, y }`, ≥ 0), `OVERLAY_CENTERED_KINDS`,
  style checks (kind, not with `position`).
- `footage/overlays.ts`: `placeOverlay` applies `moveOverlayTo` after the kind's own placement: card from
  `getDrawnOverlayCard`, clamped into the safe zone, refused on the caption band, `box`/`chips`/`chipAxis` shifted; a
  shrink's `rect` clamped into the frame on even px.
- Exports, regenerated `schema/edl.schema.json`, CHANGELOG and README, version 0.60.0, `tools/deploy` range.

## Phases
### Phase 1: style.center (test-after)
- Tests: `overlay-center.test.ts`: schema accepts and refuses; every kind centred within 1 px, size kept; identity
  without a move; chips and axis shifted; clamping at both corners; captions refused and placed with captions_yield;
  shrink on even px inside the frame; render markup and every draft coordinate moved by the same step.
- Done when: new tests pass, the marketing-kit suite, typecheck and lint pass.

## Progress
- [x] Phase 1: style.center (`npx vitest run tools/marketing-kit` green, 2078 tests; typecheck and lint clean; PR CI green at dd524c6)
