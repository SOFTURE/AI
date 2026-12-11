# Plan review: document-viewer-touch-gestures

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Committing the zoom re-renders canvases asynchronously; the kept point would be scrolled before the content grew and get clamped. | Accepted: each canvas sets its CSS size in a layout effect (stretched until drawn), and the viewer scrolls in a later layout effect. |
| 2 | Warning | Measuring the fitted width on the content would grow with the zoom (feedback loop) once the content is `w-max`. | Accepted: measure the scroll area, minus the content's padding. |
| 3 | Warning | `preventDefault` on `touchstart` stops synthetic clicks inside the area. | Accepted as is: the area holds only pages or an image; the touch handling is off for the loading and error states. |
| 4 | Suggestion | Clearing the live transform before the state update would flash the old zoom for a frame. | Accepted: the viewer clears it in the same layout effect that applies the new zoom. |
