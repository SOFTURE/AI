---
change_id: marketing-kit-cover-text-position
title: "marketing-kit: the photo cover's text block goes high, in the middle or low"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-nfmp8c
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
An adopting app's cover of a group photo (people standing in the lower half, sky above) could not keep its kicker
and title off the people: `renderPhotoCover` sets `kicker-title` (and `title-bottom`, `pill`) always in the lower half
of the centre 4:5 band, foot 120 px above its lower edge, about 63 to 80 % of a 1080×1920 cover's height. `focus` only
moves the crop. The app needs to put the same text block higher, over the sky, with the photo untouched.

## Context
- `LAYOUT_REGIONS` gives each layout one region; `getBlockPlacement` anchors the block (foot, head or centre) from the
  region; `layOutText` checks the drawn pixels stay inside the region; `buildScrim` shapes the scrim from the region.
- `title-top` and `title-center` already sit higher but draw no kicker.

## Scope
- `textPosition` (`PHOTO_COVER_TEXT_POSITIONS`: `top`, `upper`, `middle`, `lower`) for `title-bottom`,
  `kicker-title` and `pill`; refused by the other layouts. `lower` (the default) is today's place, byte for byte.
- `top`: head 48 px (band scale) under the band's top, must fit the upper half, scrim from the top. `upper`: head 15 %
  of the band under its top, must fit the upper two thirds, a stripe of scrim. `middle`: centred in the middle third,
  as `title-center`.
- The result answers `textPosition` (null for the layouts that take none).
- Tests, README, CHANGELOG, minor release.

## Decisions (auto)
- An option on the existing layouts rather than new layouts: an app's stored layout stays `kicker-title`.
- The text stays inside the centre 4:5 band, so the profile grid's crop keeps it; `top` starts just under the band's
  top (about 17 % of the cover), the app's "about 10 to 25 %".
- Placement is a small record (region, anchor, scrim) per layout and per position, replacing `LAYOUT_REGIONS`, so the
  fit check and the scrim follow the position without new branches per layout.

## Notes
- frame skipped: a concrete, seen failure with an agreed outcome (the app owner's own words).

## Follow-up in the same pull request

- The owner noted that text moved to the top sits over a bright sky; `tone: "auto"` reads the photo under the text and
  draws dark text over a light scrim there (the footage's 2.2:1 bound). Tested in `tests/og/photo-cover.test.ts`
  ("the tone auto"); `light` and `dark` unchanged byte for byte.
