# Plan: marketing-kit-more-overlay-animations

## Approach
Extend the catalogue in place: three kinds (`sticker`, `progress`, `object_box`), a list layout (`checklist`), a
punch-in knob (`style.tilt`) and a film setting (`overlaySpacingByKind`). Every new shape is laid out once in
`overlays.ts` (pure, exported helpers) and drawn from that layout by the render and the draft, so they agree by
construction; tests pin the layout and both outputs.

## Phases
1. **Schema and resolution (TDD).** `overlay-schema.ts`: kinds, `icon`, `total`, `anchor_to`, `list_layout:
   checklist`, `style.tilt`, their checks. `overlays.ts`: `placeSticker`, `placeProgress`, `placeObjectBox`, a
   checklist's layout and tick times, a tilted punch-in's covered tilt (`getPunchInMaxTilt`), `progress` outside the
   one-at-a-time rule but never on what shows with it, `overlaySpacingByKind` (the smaller spacing of two
   neighbours). Done when: unit tests cover each kind's fields, placement, refusals and the spacing rule, and an EDL
   without them resolves as before (existing suites green).
2. **Render.** `overlay-html.ts`: checklist rows with boxes and drawn ticks, sticker badge and icon (pop), progress card
   and its filling bar, object box brackets moving linearly. `compose.ts`: a punch-in's rotation tweened with its
   scale, and in the per-frame sets. Done when: markup tests pin the elements and tweens.
3. **Draft.** `draft-overlays.ts`: the same shapes as ASS; `draft.ts`: a tilted punch-in rotates the picture with the
   render's lift and shifts it by the origin's difference. Done when: event tests pin the drawings and times; an
   ffmpeg test renders a tilted draft segment.
4. **Sound, exports, docs, release.** `SOUND_EFFECT_MOMENTS` gains `sticker`, `progress`, `object_box`, `list_tick`
   (a checklist's ticks); index exports, `schema/edl.schema.json`, README, CHANGELOG, `0.48.0` (or the next free
   minor).

## Done when
- Typecheck, lint, language gate and the kit's suite green; CI green on the pull request.

## Progress
- [x] 1 Schema and resolution
- [x] 2 Render
- [x] 3 Draft
- [x] 4 Sound, exports, docs, release

## Decisions (auto)
- Checklist is a list layout, not a kind: it reuses the list's points, `item_words` and `item_at` (its ticks land on
  them); all points show from its start, unticked.
- Stickers are drawn icons (`star`, `heart`, `check`, `sparkle`, `bolt`, `exclamation`), not emoji glyphs: libass draws
  no colour emoji, so a glyph could not look the same in the draft.
- `progress` draws `value/total` and a bar that fills from `(value-1)/total` to `value/total`; one overlay per step,
  so "growing through the reel" is a run of short marks the app places.
- `object_box` moves linearly from `anchor` to `anchor_to`; no tracking in the kit.
- `style.tilt` is -4 to 4 degrees and is lowered to what the punch-in's scale covers.
