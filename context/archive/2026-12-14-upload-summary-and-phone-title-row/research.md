# Research: upload-summary-and-phone-title-row

## Question
How do `PageHeader`'s title-row classes and `Upload`'s state words work today, and what can a summary reuse?

## Findings
- `PageHeader` builds the title row with `md:` grid classes written inline; `tailwind-merge` (`cn`) resolves `flex`
  vs `grid` and `mt-3` vs `mt-0`, so an unprefixed variant collapses to `flex-col grid …` and `flex flex-wrap … mt-0`.
- Tailwind sees only literal class names in `src/notion` (the theme's `@source`), so each variant's classes must be
  written out whole.
- `Upload.tsx` keeps `STATE_STATUS` (colour and icon per state) and `clampProgress`; `Progress` takes
  `indicatorClassName` (the paused row uses `bg-orange`; `bg-green` is a palette fill).
- Gallery cases drive parity (`notion-slots.json`), the inventory and the visual baselines; a new export needs a case
  and a README line.

## Recommendation
A placement map with the classes of `title-row` (md-prefixed, unchanged) and `title-row-always` (unprefixed); a new
`UploadSummary` in `Upload.tsx` with six `summary*` message keys.
