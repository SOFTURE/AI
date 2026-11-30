# Research: theme-flat-atlas-map-zoom

## Today
- `themes/theme-flat-atlas/src/atlas/WorldMap.tsx` ("use client"): an outer `data-slot="world-map"` box
  (`overflow-x-auto`, a size container when `isFitted`), an inner `relative min-w-map-min` box with the 1000 x 500
  SVG (`role="img"`, the map's label) and an overlay layer (`absolute inset-0`, pointer events only on its children)
  holding `MapPin`s at percent positions (`projectToMapPercent`), `children` (e.g. `MapPopover`, also percent
  positions) and the hover tag of a country (mouse only, from `onPointerMove` on the inner box).
- `MapControls.tsx`: buttons only; props `onZoomIn`, `onZoomOut`, `onReset`, `isAtMaxZoom`, `isAtMinZoom`,
  `isAtStart`. No state anywhere in the package.
- Country strokes are `stroke-[0.6]` in map units; the graticule `stroke-[0.5]`.
- Tests: `tests/world-map-hover.test.tsx` (happy-dom, stubs `getBoundingClientRect` on the inner box, selects it as
  `[data-slot="world-map"] > div` and the overlay as `svg + div`), `tests/components.test.tsx`,
  `tests/theme-css.test.ts` (a list of component classes that must compile).
- `tests/repo/themes.test.ts`: a "use client" module exports only components and hooks, so view helpers go into a
  plain module.

## Findings
- Scaling the SVG with a CSS transform keeps it one paint layer; pins and the overlay must not scale, so the overlay
  is a separate box sized `zoom * 100%` and offset, which keeps percent positions of pins and popovers valid.
- Strokes in map units grow with the zoom; dividing them by a `--map-zoom` custom property keeps borders hairline.
- React's `onWheel` is passive; a non-passive native listener is needed to stop the page from scrolling.
- Pointer capture on pointerdown would retarget the click away from a pin; capture only once a drag passed a small
  threshold, and swallow the click that follows a drag (also asked by the #1537 thread for `onCountryClick`).
- #1537 adds `onCountryClick` to the same file; whoever merges second merges master in.
