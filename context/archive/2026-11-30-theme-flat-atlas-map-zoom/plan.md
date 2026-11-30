# Plan: theme-flat-atlas-map-zoom

## Approach
- `src/map/map-view.ts` (plain module): `MapView { zoom, x, y }` (the view's centre in percent of the map),
  `START_MAP_VIEW`, `DEFAULT_MIN_ZOOM` 1, `DEFAULT_MAX_ZOOM` 8, `DEFAULT_ZOOM_STEP` 2; `clampMapView(view, limits)`
  (zoom into `[max(1, min), max]`, centre into `[50/zoom, 100 - 50/zoom]`), `zoomMapViewAt(view, factor, anchor,
  limits)` (the map point under `anchor`, in percent of the viewport, stays put), `panMapView(view, dx, dy, limits)`
  (deltas in percent of the viewport), `isStartMapView(view)`, `toMapTransform(view)` (the stage's CSS transform and
  the overlay box).
- `src/atlas/use-map-view.ts` ("use client", hook only): `useMapView({ minZoom, maxZoom, step, initialView })` →
  `{ view, setView, zoomIn, zoomOut, reset, isAtMinZoom, isAtMaxZoom, isAtStart, mapProps, controlsProps }`;
  `mapProps` spreads into `WorldMap` (`isZoomable`, `view`, `onViewChange`, `minZoom`, `maxZoom`, `zoomStep`),
  `controlsProps` into `MapControls`.
- `WorldMap`: new props `isZoomable`, `view`, `onViewChange`, `minZoom`, `maxZoom`, `zoomStep`, `controls`. Zoomable:
  uncontrolled state unless `view` is given; the inner box becomes the viewport (`overflow-hidden`, `tabIndex 0`,
  `role="group"`, the map's label, `touch-action: pan-y` at zoom 1 and `none` when zoomed, no 720 px minimum and
  `fit` ignored: the map always fits and zoom replaces the sideways scroll); the SVG gets
  `translate() scale()` with origin 0 0 and `--map-zoom` for the strokes; the overlay box is sized and offset so
  pins and children keep their size. Gestures: wheel (non-passive, anchored at the pointer, lets the page scroll at
  a limit), one-pointer drag pans, two-pointer pinch zooms about the midpoint and pans with it, a click after a drag
  of more than 4 px is swallowed in the capture phase, keyboard on the viewport (`+`/`=`, `-`, `0`, arrows by a
  tenth). Step changes (buttons, keys) animate with `motion-safe:` transitions; gestures do not animate. `controls`
  renders over the viewport's corner, outside the zoom.
- Not zoomable: markup and behaviour unchanged.

## Phases
### Phase 1: view math and hook (TDD)
- Tests first in `tests/map-view.test.ts`: clamp (zoom limits, min below 1, centre bounds at zoom 1 and 4), zoom at an
  anchor keeps the point, pan clamps, start detection, transform values; `useMapView` steps, limits, reset, prop
  bundles.
- Done when: the new tests pass.

### Phase 2: WorldMap zoom layer and gestures (TDD)
- Tests first in `tests/world-map-zoom.test.tsx` (happy-dom): not zoomable leaves the markup as it was; zoomable
  renders the viewport (group, focusable) and applies the transform for a controlled view; wheel zooms about the
  pointer and calls `onViewChange`; drag pans and swallows the click on a pin after it, a plain click still reaches
  the pin; pinch zooms; keys zoom, pan and reset; `controls` render outside the stage; uncontrolled state works;
  `useMapView` wired to `MapControls` through a rendered map.
- Code, exports (`index.ts`: hook and math; `world-map.ts` re-exports them too), `theme-css.test.ts` classes,
  README, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run themes/theme-flat-atlas` passes; typecheck, lint, build pass; a Chromium check of a
  zoomed map (wheel, drag) shows crisp hairline borders, pins at size and no page scroll.

## Decisions (auto)
- Prop `isZoomable` (booleans read as questions, AGENTS.md) rather than the issue's `zoomable`.
- A hook (`useMapView`) rather than a context: the app places `MapControls` where it wants, or in `controls`.
- Zoom step 2, max 8, min 1 (the whole map); a zoomable map always fits its box (no 720 px minimum, `fit` ignored).
- `controls` sit in the bottom right corner of the map box (`absolute right-3 bottom-3 z-40`), found in the Chromium
  check: a slot the app had to position itself rendered off-box.
- Strokes divide by the zoom so borders stay hairline; the planned dots grow with the land, as a printed map would.
- Released as a minor: new opt-in props and exports, nothing changes for a map that is not zoomable.

## Progress
- [x] Phase 1: view math and hook (TDD) (a85d803; `tests/map-view.test.ts` 7 and `tests/use-map-view.test.tsx` 3 red first, then green)
- [x] Phase 2: WorldMap zoom layer and gestures (TDD) (`tests/world-map-zoom.test.tsx` 8 red first, then green; `npx vitest run themes/theme-flat-atlas` 108 passed; typecheck, lint incl. language, build green; Chromium 1243 on a fitted map with `useMapView` and `MapControls`: wheel at 1200 px zoomed to 6.05 about the pointer with the page at scrollY 0, a mouse drag panned, pins stayed 40 px, the country edge computed to 0.099 map units (about 0.7 px on screen), reset and `+`/ArrowLeft on the focused map worked, iPhone 13 taps on zoom in reached zoom 4 with no page overflow (scrollWidth 390), no console errors)
