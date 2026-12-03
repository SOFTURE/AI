# Research: theme-notion-tab-bar-status-1635

## Current state
- `themes/theme-notion/src/notion/TabBar.tsx`: each tab is a link with `{icon}{label}{count}`; the link class carries
  `[&_svg]:size-4`, so every svg inside a tab is 16 px. `aria-current="page"` only on `tab.key === current`.
  `useStripScroll(strip, current)` scrolls the current tab into the strip and keeps the overflow marks in step.
- The nav class carries `border-b border-border`; the current tab draws a 2 px underline with `after:`.
- `tests/notion/TabBar.test.tsx` pins the exact markup and link class; `TabBar-scroll.test.tsx` covers the scrolling
  and overflow marks in happy-dom; `tests/fixtures/notion-slots.json` records the gallery's slot classes; the gallery
  has one inline `TabBar` case (in `gallery.png`).
- The theme's tones: `src/notion/tones.ts` (`TONE_TEXT`: `text-green`, `text-orange`, `text-red`, `text-gray`);
  `ResultBadge` maps them to lucide icons (`CircleCheck`, `TriangleAlert`, `CircleX`, `Circle`) with
  `ICON_STROKE_WIDTH`. `sr-only` is used for hidden labels (breadcrumb, dialog close).
- The theme's `cn` merges its own size tokens (`h-touch-target` replaces `h-control-height` in the touch test).

## Findings
- A status icon inside the tab would be forced to 16 px by `[&_svg]:size-4` (same specificity, emitted later): the
  mark needs `size-3.5!` (the important suffix, already used in `sidebar.tsx`).
- The accessible name of a link is its text content: a `sr-only` span after the mark adds the label to it; a leading
  ", " keeps it apart from the label or count when read ("ASYSTENT, all current").
- With `current` `null` the scroll effect has no tab to bring into view; the overflow marks still have to be set.
- A nested strip reads as subordinate without its own full-width border and with the current tab as a filled pill
  (`bg-accent`), so only the first strip carries an underline.

## Options
1. `status` as data (`tone`, `label`), the theme owns icon and colour (the issue's ask); `level` prop for the sub look.
2. A `status` ReactNode slot: every app would pick its own shapes again and could forget the accessible text.

Recommendation: option 1.
