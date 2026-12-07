---
change_id: marketing-kit-hook-place-gap
title: "marketing-kit: a hook title's place label never touches its title"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-hook-place-gap
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent
A hook title's place label (the pin and "city, country" on the row above the title) keeps clear of the title's lines in
the render and the draft, with a card and with the highlight backdrop, for any common heading font.

## Context
An adopting app published a reel whose hook title used `style.backdrop: "highlight"` with a `place`: the first line's
mark covered the bottom of the place's letters. The render set the place row's gap as `margin-bottom:.12em` in the
place's own size (about 0.066 of the title's size); a highlight mark is an inline box whose background covers the
heading font's content area plus `.04em` padding, so it reaches above the line's 1.15 em box by
`(contentArea - 1.15) / 2 + 0.04` em, more than that gap for a display face with a content area over about 1.2 em. The
draft placed the first line `fontSize * 0.12` below the place's line and drew its mark the same way.

## Constraints
- Draft and render keep the same gap (the draft matches the render).
- The card's measured content (`getTitleContentSize`) includes the gap, so the zone other overlays avoid is the drawn one.
- Tests lock it on real pixels in Chromium and libass, and fail without the fix.

## Decisions (auto)
- One gap per backdrop in ems of the title's size (`HOOK_PLACE_GAP_EM`: card 0.12, highlight 0.3), set in px on the
  place row in the render and used by the layout and the draft. The layout does not know the brand's fonts, so the
  highlight gap covers marks of heading fonts with a content area up to 1.5 em and still leaves a clear gap.
- A card's render gap moves from 0.12 of the place's size to 0.12 of the title's size, the draft's and the layout's
  value already, so a card's text moves a few px down in the render and matches the draft.

## Notes
- research skipped: the findings (the CSS rules, the draft's offsets and the mark's reach) are in Context.
- frame skipped: a layout bug with a clear cause.

## Done
A hook title's place label keeps `HOOK_PLACE_GAP_EM` of the title's size above its first line (card 0.12, highlight
0.3) in the layout, the render and the draft. Locked by `tests/hook-place-clear-of-title.test.ts` (Chromium render and
libass draft of six hook titles with a place, with the fixture heading font and one whose content area is 1.45 em:
at least three clear rows at 540x960 between the place's letters and the marks or the title; fails without the fix)
and `overlay-motion.test.ts` (gap sizes, card heights, markup and draft offsets). Released as marketing-kit 0.54.0.
