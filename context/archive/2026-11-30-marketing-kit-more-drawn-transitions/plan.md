# Plan: marketing-kit-more-drawn-transitions

## Steps

1. `drawn-transitions.ts`: the seven kinds, their frames, `TRANSITION_DIRECTIONS` and `TransitionMatch`, the builder
   per kind (`zoom_blur` zoompan + blur steps; `slide` overlay; `push` hstack/vstack + moving crop; `glitch` wrapped
   shifts + `rgbashift` steps; `light_leak` two blends; `spin` rotate + covering zoom + blur steps; `match_cut`
   moved overlay + fade blend), `getDrawnTransitionStyle`, `getMatchOffset`.
2. `film.ts` `CUT_TRANSITIONS`; `edl.ts` schema (`direction`, `match`), `validateEdl` refusals, `diffEdl` lines;
   config schema text.
3. `draft.ts` and `picture.ts` pass the segment's style to the builder.
4. `sound-effects.ts` moments.
5. Tests: exact filter strings per kind, the style helper, the EDL refusals, ffmpeg draft-against-picture for every
   kind (existing loop) and for slide right/down, push up, a matched match cut; the fringe test (light leak tinted on
   purpose).
6. README, CHANGELOG, 0.48.0, `tools/deploy` range, lockfile, exports.

## Progress

- [x] 1 Builders (`drawn-transitions.ts`).
- [x] 2 Schema and checks (`film.ts`, `edl.ts`, `config/schema.ts`).
- [x] 3 Draft and picture pass the style.
- [x] 4 Sound-effect moments.
- [x] 5 Tests: `drawn-transitions.test.ts` 46/46 (every kind and the styled variants on ffmpeg, draft against picture
  within 6 levels a frame at 54x96); `npx vitest run tools/marketing-kit`: 1789 passed, 148 skipped (Chromium), one expectation updated (`edl.test.ts`: `spin` is now a valid transition, the refused name is `wobble`); typecheck, ESLint and the language gate clean; `npm run schema` regenerated.
- [x] 6 README, CHANGELOG 0.48.0, `tools/deploy` range, lockfile, exports.

## Decisions (auto)

- `direction` and `match` as segment fields rather than more enum values (`slide_left`, ...): one sound-effect
  moment per kind, and the app's density rules count kinds.
- A match cut without `match` is a short dissolve, so an EDL that names one never fails.
- The light leak's warmth is a lerp towards a fixed warm colour in YUV, not a screen blend: the same in every
  ffmpeg build and at both sizes.
