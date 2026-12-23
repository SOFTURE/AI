# Research: theme-notion-page-layout-min-column

## Findings
- `themes/theme-notion/src/notion/PageLayout.tsx`: `grid w-full min-w-0 gap-4` plus the width classes; no
  `grid-template-columns`, so the single implicit column is `auto` and its minimum is the items' min-content width.
- A grid item's automatic minimum (`min-width: auto`) is its min-content width; `overflow-wrap: break-word` does not
  lower min-content (only `anywhere` does), so a 60-character word sets the track's width.
- `grid-cols-1` in Tailwind v4 is `grid-template-columns: repeat(1, minmax(0, 1fr))`: the track can shrink to zero and
  the word wraps.
- `visual/fit.spec.ts` already holds geometry tests on clones of gallery components; the gallery renders a
  `PageLayout` case, and the phone projects run at 390 px.

## Options
1. `grid-cols-1` on the layout (chosen).
2. `[&>*]:min-w-0`: also works, but overrides children's own minimums and is less obvious.
