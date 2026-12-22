---
change_id: marketing-kit-cover-people
title: "marketing-kit: the photo cover finds the people and keeps its text off them"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-cover-people
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
An adopting app checks whether a cover's text hides the subject only against one focus point
(`isPointUnderCoverText`), so a group photo whose people stand in the lower half answers "clear" while the default
`lower` text lies over their bodies. The app needs the people found as boxes, whom the text covers, which text position
covers no one, and a `textPosition: "auto"` that draws there, with the photo untouched and no paid call.

## Context
- `renderPhotoCover` (0.78.0) takes `textPosition` (`top`, `upper`, `middle`, `lower`) for `title-bottom`,
  `kicker-title` and `pill`; `layOutText` lays the block out and checks it fits its region; the scrim follows it.
- The kit already runs small networks in plain TypeScript from shipped weights (Silero VAD, CAM++).

## Scope
- `findPhotoPeople`: YOLOX-Nano (Apache 2.0) run in TypeScript from `models/yolox-nano-416.{json,f16}`; person class
  only; EXIF orientation applied; boxes as fractions of the upright photo.
- `renderPhotoCover`: `findPeople`, `people` (an earlier finding), `peopleModelsDir`; `textPosition: "auto"`; the
  result's `people` (boxes on the cover, `covered`, `positions`, `clearPosition`, `found`). Without them, byte for byte
  as before and `people: null`.

## Done
- 0.79.0: `findPhotoPeople`, `PHOTO_COVER_TEXT_POSITION_OPTIONS`, `CoverPeople`; tests on public-domain composites.
