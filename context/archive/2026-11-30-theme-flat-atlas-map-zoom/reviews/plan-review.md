# Plan review: theme-flat-atlas-map-zoom

Verdict: approve with two fixes applied.

- Warning (applied): the hook lives in a "use client" module, so the pure math must sit in a plain module or the
  repository test for client modules fails; the plan now splits `map-view.ts` and `use-map-view.ts`.
- Warning (applied): pointer capture on pointerdown would steal the click from pins and from #1537's
  `onCountryClick`; the plan captures only after the drag threshold and swallows the click after a drag.
- Suggestion (kept): `touch-action: pan-y` at zoom 1 lets an inline map on a page keep vertical page scrolling while
  pinch still reaches the map.
- The overlay box approach keeps every existing percent position (pins, `MapPopover`, the hover tag) valid without
  changing their components. A map that is not zoomable keeps its markup, so the existing hover tests and #1537's
  change stay valid. Tests cover the empty (not zoomable), boundary (limits, clamping) and failure (click after drag)
  cases. Minor release fits.
