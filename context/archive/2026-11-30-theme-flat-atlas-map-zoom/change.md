---
change_id: theme-flat-atlas-map-zoom
title: "theme-flat-atlas: built-in zoom and pan for WorldMap, wired to MapControls (issue #1538)"
status: archived
roadmap_item: null
issue: 1538
branch: claude/project-thread-ib127f
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
`WorldMap` gets opt-in zoom and pan (wheel, pinch, drag, keyboard), clamped to the map's bounds, controlled or
uncontrolled, and a `useMapView()` hook that `WorldMap` and `MapControls` share, so an adopting app gets a usable map
on a phone without writing its own zoom layer or overriding the theme's internal markup. Animated steps respect
`prefers-reduced-motion`. Issue #1538 (`enhancement`, `theme-flat-atlas`).

## Context
theme-flat-atlas 0.5.0: `MapControls` renders plus, minus and reset buttons but only calls back; `WorldMap` is a
static SVG with HTML pins and an overlay, scrolling sideways below 720 px. An adopting app wrote about 300 lines of
zoom code and overrode the SVG wrapper's transform.

## Scope
- `src/map/map-view.ts` (pure view math), `src/atlas/use-map-view.ts` (hook), `WorldMap.tsx` (zoom layer and
  gestures), exports, tests, README, CHANGELOG `Unreleased`.
- Out of scope: country click handlers (#1537, a parallel change on the same file); a tiled or re-projected map.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the API shape, and the cheaper path (a hook over the existing controls)
  is the one taken.

## Done
`WorldMap` zooms and pans when `isZoomable`: wheel and pinch about the pointer, drag, keys on the focused map, clamped
to the map, a drag swallowing its click; controlled `view` / `onViewChange`, limits, `zoomStep` and a `controls` slot
in the bottom right corner; hairline borders and pins at size when zoomed; `motion-safe` step animation.
`useMapView()` shares one view between the map and `MapControls`; the view math is exported. Tests (18 new), README,
CHANGELOG `Unreleased`. An adopting app drops its own zoom layer and its overrides of the map's markup.
