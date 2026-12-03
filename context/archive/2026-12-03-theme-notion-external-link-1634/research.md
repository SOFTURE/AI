# Research: theme-notion-external-link-1634

## Current state
- `src/notion/List.tsx` `ListEntry`: with `href` the title is a `Link` (`linkComponent`, `a` by default) stretched over
  the row; `list-entry-arrow` (`aria-hidden`, `h-5`, `text-muted-foreground`) holds `ChevronRight` at `size-4` with
  `ICON_STROKE_WIDTH`. No way to change the icon, `target` or `rel`.
- Copy lives in `src/messages/en.ts` (`notionMessages.en`); components fill `{placeholders}` with a local helper
  (`Document.tsx` `fill`) and take overrides by prop.
- Visually hidden text uses `sr-only` inside the named element (`Steps`, `BreadcrumbEllipsis`), so it joins the
  link's accessible name.
- lucide-react ships `ExternalLink` (box with arrow) and `ArrowUpRight`; no `Github` in 1.x.
- Every export must appear in the README and in a gallery case (`tests/inventory.test.ts`); gallery cases feed the
  slot fixture (`tests/fixtures/notion-slots.json`) and the four `gallery.png` baselines.

## Findings
- The GitHub mark (Octicons `mark-github`, MIT) is a filled 16x16 path; drawn in a `viewBox="0 0 16 16"` svg with
  `fill="currentColor"` it takes the muted colour like the lucide icons. It has no stroke, so "same stroke" means the
  same colour and size only.
- `target`/`rel` passed to `linkComponent` reach a Next.js `Link` (it forwards anchor props); the
  `ListEntryLinkComponent` type gains optional `target` and `rel` so an app's component sees them typed.
- The hint inside the link: `<span class="sr-only">, opens in GitHub, new tab</span>` makes the accessible name
  "Title, opens in GitHub, new tab".

## Options
1. `external` prop on `ListEntry` (boolean or `{ icon, label, hint }`) plus `GitHubIcon` and `ExternalTextLink`
   sharing one hint helper (the issue's proposal).
2. A generic `trailingIcon` slot: leaves new tab, `rel` and the hint to every app.

Recommendation: option 1.
