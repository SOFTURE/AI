# Implementation review: theme-flat-atlas-map-zoom

Verdict: approve. The diff matches the plan: `src/map/map-view.ts` (plain view math, exported from the root and the
`world-map` entry), `src/atlas/use-map-view.ts` (the hook only, so the client-module rule holds), `WorldMap.tsx`
(opt-in `isZoomable`, controlled `view` / `onViewChange`, limits, `zoomStep`, `controls`), README, CHANGELOG
`Unreleased`, tests (18 new). A map that is not zoomable keeps its markup and classes apart from the stroke widths,
which compute to the same 0.6 and 0.5 map units at zoom 1, so the hover tests and the parallel #1537 change stay
valid.

- Correctness: the view is clamped on every path (wheel, drag, pinch, keys, hook, controlled props); the wheel only
  calls `preventDefault` when it changes the zoom, so the page scrolls at a limit; pointer capture happens only once a
  drag passes 4 px, so a tap still clicks a pin, and the click after a drag or pinch is swallowed in the capture
  phase (covers #1537's `onCountryClick` too). Non-finite wheel deltas are ignored.
- The hover tag is converted to map percent, so it stays under the pointer when zoomed (tested).
- Accessibility: the zoomable viewport is a focusable named group with a visible focus outline; keys act only when
  the map itself has focus, never on a pin. Steps animate with `motion-safe:` only, gestures never animate.
- Fix applied during the run: the `controls` slot had no position, so controls without the app's own classes fell
  outside the box; the slot now sits in the bottom right corner.
- No Polish outside dictionaries; no new dependency. Released as a minor (new opt-in props and exports).
