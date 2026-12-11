# Plan: document-viewer-touch-gestures

## Approach
A new `document-gestures.ts` holds pure helpers (`clampDocumentZoom`, `getNextZoomStep`, `getDoubleTapZoom`,
`getPinchZoom`, `getScrollForFocus`, `getPinchTransform`) and `useDocumentGestures`, which wires non-passive touch
listeners on the viewer's scroll area: one finger scrolls the area by the finger's move and glides after a flick
(requestAnimationFrame, friction 0.95 per 16 ms); two fingers scale the content live with a CSS transform around the
midpoint, and on release commit the zoom with a focus (content point and view point); a double tap (two short taps
within 300 ms and 30 px) commits 200 % or back to 100 %. The area gets `touch-action: none` and refuses Safari's
`gesturestart`, so the browser never zooms the page. `DocumentViewer` keeps a continuous zoom (no index), applies
the focus's scroll in a layout effect after the pages took their new size (each canvas sets its CSS size in its own
layout effect, stretched until drawn again), and wraps pages and images in a `w-max min-w-full` content with
auto-margin centring so wide pages scroll to both edges.

## Phases
1. **Gestures and viewer, test-first.** `tests/notion/document-gestures.test.tsx`: helper bounds and steps; one-finger
   drag both ways; glide slows and stops, a new touch stops it, a slow drag does not glide; pinch out live transform
   then commit at 200 % with the point kept; pinch clamps at 50 % and 300 %; two-finger move without a pinch only
   scrolls; lifting one finger drags on; double tap in and out; slow, far, long taps and a drag between taps are no
   double tap; buttons step on from a pinched zoom; an image pinches; a new document resets to 100 %; nothing is
   taken over when there is nothing to zoom.
2. **Docs and version.** README, CHANGELOG, exports, slot fixture, 0.59.0.

## Done when
- New tests pass; theme-notion suite, typecheck, ESLint and language gate green; CI green; an adopting app's phone
  e2e (Chromium touch through CDP) pinches, drags and double-taps a real PDF with the page's visual viewport at scale 1.

## Progress
- [x] 1 Gestures and viewer with tests (theme-notion suite 1850 green, 21 new)
- [x] 2 Docs and version (README, CHANGELOG, index exports, notion-slots fixture, 0.59.0)

## Decisions (auto)
- Own one-finger drag rather than the browser's scroll: the browser's scroll and its pinch cannot be split on iOS
  (`touch-action: pan-x pan-y` still leaves a scroll lock and a pinch that starts as a pan), and a drag we own works
  the same under the dialog's scroll lock.
- Zoom range unchanged (50 % to 300 %); pinch is continuous inside it, the buttons go to the next step.
