# Research: theme-notion-page-header-title-row-1652

## Current state
- `themes/theme-notion/src/notion/PageHeader.tsx`: a `header` (`flex flex-col`) with, in order, the breadcrumb, the
  icon box, the h1, `children`, the description and the actions row (`mt-3 flex flex-wrap gap-1`, `items-center`
  with a `status`). The actions wrapper has no `data-slot`.
- `tests/notion/PageHeader.test.tsx` pins the exact markup; `tests/fixtures/notion-slots.json` records the gallery's
  slot classes; the gallery has `PageHeader` and `PageHeader[status]` cases (in `gallery.png`).
- `PageLayout`'s `header` prop is `PageHeaderProps`, so a new prop reaches it without a change there.

## Findings
- The DOM order has to stay (h1, children, description, actions), because on a phone the actions sit under the
  description. Moving the actions next to the h1 from md up is a layout job: a two-column grid on the header from md
  (`minmax(0,1fr) auto`), every child across both columns, the h1 in column 1 and the actions in column 2 on the h1's
  row. The h1's row is known in the component: 1 + crumbs + icon.
- `children` can be any number of elements, so the "every child spans both columns" rule has to be a child selector
  (`md:*:col-span-full`), and the h1 and the actions override it with the important suffix (same specificity
  otherwise; `!` is already used in the theme, `size-3.5!`).
- `minmax(0,1fr)` lets a long title wrap in its column instead of running under the actions; below md nothing
  changes, so 390 px has no sideways scroll.
- Rendering the actions twice (one per breakpoint) would mount interactive content twice: rejected.

## Options
1. The grid from md with explicit rows for the h1 and the actions (no extra markup, DOM order kept).
2. A flex row wrapper around the h1 and the actions: moves the actions above the description on a phone.

Recommendation: option 1.
