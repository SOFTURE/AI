# Research: theme-notion-badge-wrap-1609

## Current state
- `src/ui/badge.tsx`: `badgeVariants` (cva) base classes `inline-flex w-fit max-w-full shrink-0 items-center
  justify-center-safe gap-1 overflow-hidden ... whitespace-nowrap`; variant `tag` adds `h-5 rounded-xs px-1.5 py-0
  text-sm font-normal`. Axes `variant` and `color`; `tests/gallery/cases.tsx` `CVA_AXES` lists the axes and the gallery
  renders the full matrix of them, so a new cva axis would multiply the gallery and its baselines.
- `tests/upstream/deltas.ts` records every difference from the shadcn upstream `badge.tsx`; the `Badge` function body is
  part of what it compares.
- The theme already uses `wrap-anywhere` (`DetailTable`) and `break-words` (`Code`, breadcrumb), so both generate CSS.

## Findings
- The text of a badge is an anonymous flex item of an `inline-flex` box; its automatic minimum width is its
  min-content width. `overflow-wrap: break-word` does not lower min-content, so one long word still overflows (and is
  clipped by `overflow-hidden`); `overflow-wrap: anywhere` does, so the word breaks inside the badge. `wrap-anywhere`
  is the safer class for a narrow column.
- `h-5` on the tag must become `h-auto min-h-5` so one line keeps 20 px and more lines grow; `tailwind-merge` (`cn`)
  resolves `h-5` against `h-auto` and `whitespace-nowrap` against `whitespace-normal`.
- Several centred lines read badly in a chip; `text-start` keeps wrapped lines left-aligned while a one-line badge
  still centres through `justify-center-safe`.

## Options
1. A cva axis `wrap`: typed through `VariantProps`, but doubles the gallery matrix and its baselines.
2. A boolean prop that appends one class string (`BADGE_WRAP_CLASSES`) after the variant classes and marks the element
   `data-wrap`: no new axis, a browser test reads the attribute.

Recommendation: option 2.
