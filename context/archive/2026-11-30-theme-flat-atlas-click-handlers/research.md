# Research: theme-flat-atlas-click-handlers

## Findings
- `src/atlas/CountryChip.tsx` renders `<span data-slot="country-chip" data-status>`; no `"use client"`, so it stays
  usable from a Server Component. A handler prop is fine there: only a client parent can pass a function, and the
  file itself needs no directive (the same holds for `MapPin`, which takes `onClick` without one).
- The package's interactive look: `cursor-pointer`, `focus-visible:outline-2 focus-visible:outline-offset-2
  focus-visible:outline-accent` (`ChipRail`, `button-look.ts`, `MapControls`). Hover on outlined controls darkens the
  line (`border-line-strong`) or lays `bg-foreground/7` over the fill.
- `src/atlas/WorldMap.tsx` (`"use client"`) draws every country as `<path data-id>` inside one `role="img"` SVG; a
  shape with no id (`shape.id === null`) has no `data-id`. The hover tag already finds the country with
  `event.target.closest("path[data-id]")` on the inner relative `<div>`. Pins and overlay children sit in a layer
  above the SVG; their clicks have targets outside any `path`, so a delegated handler on the same `<div>` ignores
  them without extra checks.
- Keys: `countries` and `countryLabels` use the numeric code as a string (`"616"`); the click callback must use the
  same key so the app can look up its own data.
- Map shapes are not focusable: 170+ tab stops inside one image would be worse than the text list of countries the
  docs already ask an app to put beside the map. A `CountryChip` button in that list is the keyboard path.
- Tests: `tests/components.test.tsx` (static markup), `tests/world-map-hover.test.tsx` (happy-dom, `fireEvent`),
  `tests/theme-css.test.ts` (classes the compiled CSS must contain).

## Risks
- #1538 adds drag-to-pan to the same map; a drag ending over a country would fire a click. Told the #1538 thread to
  suppress the click after a drag.
