# Plan: marketing-kit-drop-pace

## Approach
Pace helpers in `overlay-motion.ts` (`getDropLetterGap`, `getDropFallSeconds`, `getDropSeconds`, a `speed` argument
on `getDropLetterTimes` and `getDropOffsetAt`); `isDroppedOverlay` in the schema allows `typing_speed`;
`fitDropSpeed` and `OverlayLook.dropSpeed` in `overlays.ts`; `getDropTweens` and `getDropText` take the pace.

## Phases
1. **Test-first.** `overlay-text-cards.test.ts`: the schema reads drop + typing_speed and refuses it on a pop end word;
   the pace helpers; `fitDropSpeed` (kept, raised, capped); `dropSpeed` only with an own pace; render tweens (stagger
   0.2, fall 0.4 at 5/s) and draft fade-in times for end word, keyword and hook title, including a raised pace. Then
   the code, CHANGELOG, 0.72.0, deploy's peer range.

## Done when
- footage suite, typecheck, lint, build green; 0.72.0 released.

## Progress
- [x] 1 Test-first: new tests red before (schema refusal, missing helpers), green after: overlay-text-cards +
  overlay-kinds 55 of 55; footage suite 1514 of 1514 (local, ffmpeg 6); typecheck and lint green.
