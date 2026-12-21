# Plan: marketing-kit-slow-drop

## Approach
One phase, TDD: the schema's lower bound for `typing_speed` becomes `MIN_OVERLAY_DROP_SPEED` (1); the overlay rule
refuses a typed entrance, a search bar or a note strip under `MIN_OVERLAY_TYPING_SPEED` (4) with a message naming both.

## Phases
### Phase 1: the slow drop
- Tests first: `overlay-kinds.test.ts` (typed under 4 refused with the new message, drop under 1 refused by the
  schema), `overlay-text-cards.test.ts` (2.2 and 1 letters a second kept by `fitDropSpeed`, exact drop seconds).
- `overlay-schema.ts`, `index.ts` export; CHANGELOG 0.73.0, version, deploy range, schema regenerated.
- Done when: the marketing-kit tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the slow drop (tests first; kit tests, typecheck, lint green locally)
