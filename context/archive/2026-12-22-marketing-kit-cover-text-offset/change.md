---
change_id: marketing-kit-cover-text-offset
title: "marketing-kit: a precise height for the photo cover's text, inside the networks' safe zones"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-cover-text-offset
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
An adopting app needs to set its cover's kicker and title at an exact height, between the four `textPosition` bands,
without the text ever going under the top bar or the name, caption and buttons the Reels, TikTok and Shorts apps
draw over a vertical video.

## Context
- 0.78.0 placed the block by a placement record (region, anchor, scrim); `layOutText` measures the drawn pixels and
  checks them against the region's rows.

## Scope
- `textOffsetPercent` (0 to 100) for `title-bottom`, `kicker-title` and `pill`; refused with `textPosition` and by the
  other layouts; out-of-range values refused by the schema naming the edge value.
- `getCoverTextArea(size)`, `COVER_SAFE_TOP`, `COVER_SAFE_BOTTOM`; region "safe area"; anchor "offset".
- The result answers `textOffsetPercent`; tests, README, CHANGELOG, minor release (0.80.0: 0.79.0 went to the people finder released alongside).

## Decisions (auto)
- Safe zones, checked 2026-12-22, the largest of the three networks: top 15 % (Google's vertical safe zone 288 of
  1920 px; TikTok 240; Meta 14 %), foot 35 % (Meta's and Google's 672 of 1920; TikTok 660). Kept as fractions of the
  height so a preview scales. The right-hand buttons' column is left out: the block stays centred like every position.
- The offset places the drawn block (shadow included): laid out once at the area's top, measured, moved by whole rows.
  So 0 and 100 touch the area's edges and every value fits a block that fits; there is no "nearest value" to name
  except the schema's 0 and 100.
- Scrim: a soft stripe around the text, as `upper` and `middle`.
- With 0.79.0's `textPosition: "auto"`: the offset is refused beside any `textPosition`, `auto` included (one of
  them places the block). `findPeople` and `people` still work with an offset: `people.covered` is measured on the
  offset block, `positions` and `clearPosition` still list the four positions.

## Notes
- frame skipped: the outcome is the adopting app's recorded item, the mechanism already exists (0.78.0).
- research: the placement code was read in 0.78.0's change (same file, same day); the safe zones are above.
