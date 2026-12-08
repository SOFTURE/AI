# Plan: marketing-kit-keyword-side-and-caption-yield

## Approach
Two additions to the overlay catalogue, laid out once in `overlays.ts` and read by both the render and the draft.

## Phases
1. **Schema, placement, captions (TDD).** `overlay-schema.ts`: `side` in `OVERLAY_POSITIONS` (keyword only; refuses
   `align: center`), `captions_yield` (refused on a `punch_in`). `overlays.ts`: `placeSideKeyword` (column, wrap,
   shrink, refusal), placement without the caption band for a yielding overlay, `getCaptionYieldWindows`.
   `captions.ts`: `getCaptionYieldTweens`, `withholdCaptionEvents`; `compose.ts` and `draft.ts` use them.
   Done when: unit tests pin the column's box (both sides, wrapped, shrunk, refused), the schema refusals, a yielding
   box on the caption rows, the exact tweens and the cut events; the existing footage suite stays green.
2. **Docs and release.** Exports, `schema/edl.schema.json`, README, CHANGELOG, 0.50.0, the deploy package's range.

## Done when
- Typecheck, lint, language gate and the kit's suite green; CI green on the pull request.

## Progress
- [x] 1 Schema, placement, captions
- [x] 2 Docs and release

## Decisions (auto)
- The side column sits at the region's middle row (beside a face in the top of the frame).
- A yielding overlay hides the captions for its whole stay; the fade is 0.15 s, halved for a very short window.
