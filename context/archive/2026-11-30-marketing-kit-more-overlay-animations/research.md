# Research: marketing-kit-more-overlay-animations

## How it works today (0.47.0)
- `overlay-schema.ts`: 13 kinds, `KIND_FIELDS` (what each kind needs and refuses), style knobs checked per kind
  (`checkOverlayStyle`), the zod `overlaySchema` the EDL reads.
- `overlays.ts`: `resolveEdlOverlays` finds each start, keeps it inside one shot (`findShotSpan`), places it
  (`placeOverlay`: marks, side texts and lists, notes, end words, cards) and checks timing (`findTimingProblems`: one
  counted overlay at a time, `overlayMinSpacing` between counted starts; hook titles and end words live in the top
  band and only must not overlap what shows with them).
- Render (`overlay-html.ts`): one clip per overlay, HTML + GSAP tweens; marks are full-frame SVGs; a list stack is a
  growing card. Draft (`draft-overlays.ts`): ASS events, drawings (`getPolygonDrawing`, `getStrokeDrawing`,
  `getRoundedRectDrawing`), motion via `getDraftMotion` / `getMotionTags` (pop scales about the card), eased clips
  (`getEasedClipTags`), per-frame steps (`getFrameSteps`).
- Punch-in: `compose.ts` tweens the video's `scale` about its `transform-origin` (50 % 42 %, or the camera anchor);
  over a moving zoom it sets the scale every frame (`getComposedScaleSets`). The draft multiplies the zoompan zoom by
  each punch-in's lift (`buildPictureFilters`, linear rise and fall).
- Sound: `getOverlayMoments` maps an overlay to `overlay.kind` (a list's points, a note's look and tick aside), so a
  new kind needs only its moment in `SOUND_EFFECT_MOMENTS`.

## Answers
- **Emoji in a sticker:** the draft draws with libass, which has no colour emoji; a glyph would differ between draft
  and render. Stickers are drawn icons from a fixed catalogue (polygons shared by both renderers), on a round badge.
- **object_box without a tracker:** the EDL gives the box at its start (`anchor`) and, optionally, at its end
  (`anchor_to`), read off the clip's frames; the box moves linearly between them. A longer or curved path is split
  into consecutive boxes.
- **Tilt:** a rotation of the picture needs extra zoom to keep the frame covered; the tilt is lowered to what the
  punch-in's own scale covers (corners of the frame mapped back into the source), so no edge ever shows.
- **Spacing per kind:** `overlaySpacingByKind` beside `overlayMinSpacing`; two neighbours keep the smaller of their
  kinds' spacings, so a kind at 0 s may sit next to anything.

## Risks
- Draft and render drift on the new shapes: every geometry (checklist rows and boxes, sticker icon and badge, progress
  card and bar, object box brackets) is computed once in `overlays.ts` and read by both renderers.
- The draft's tilt rotates about the frame's centre after the zoom while the render rotates about the transform origin;
  the draft shifts its picture by the difference so the two agree.
