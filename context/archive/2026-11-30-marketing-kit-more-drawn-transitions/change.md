---
change_id: marketing-kit-more-drawn-transitions
title: "marketing-kit: seven more drawn transitions, with a direction and a match"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-more-drawn-transitions
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent

An adopting app's owner found the kit's three drawn transitions (`whip`, `card`, `paper`) too few for a dynamic
two-minute reel and asked for a zoom blur, a slide and a push (with a direction), a glitch, a light leak, a spin and a
match cut matched on the subject's position. Each must draw the same frames in the draft and in the render's
picture, as the existing ones do, and be a sound-effect moment so the app can give it a sound (0.47.0).

## Context

- `tools/marketing-kit/src/footage/drawn-transitions.ts` builds every drawn transition as ffmpeg filters
  (`buildDrawnTransitionFilters`), called by the draft (`draft.ts`, `buildDrawnJoin`) and by the render's picture
  (`picture.ts`, `buildDrawnPieceGraph`): one builder, two frame sizes.
- The EDL's segment (`edl.ts`) carries `transition` from `CUT_TRANSITIONS` (`film.ts`); `sound-effects.ts` keys the
  moments by transition.
- The ffmpeg test in `drawn-transitions.test.ts` iterates `DRAWN_TRANSITIONS`, so every new kind is compared draft
  against picture frame by frame.

## Constraints

- An EDL without the new values draws exactly as before (existing tests unchanged but the list of names).
- No asset from outside the code (the flare, the shifts and the turn are expressions).
- A minor release (0.48.0), `tools/deploy` dev range, lockfile.

## Done

Seven drawn transitions with `direction` and `match` on the segment, compared draft against picture on ffmpeg for
every kind and for the directed and matched variants; released as 0.48.0.
