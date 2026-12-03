# Implementation review: theme-notion-board-refusing-drop-1636

Verdict: approve. The collision detection now returns no target while the pointer is inside a column that refuses the
lifted card, checked before the hit test, so neither `pointerWithin` nor the `rectIntersection` fallback can pick a
card of a neighbouring column from there, and the stale `lastOverId` is not reported. The drag end then takes the
existing "over nothing" path: no move, the origin place, `onDragEnd(id, null)`, the `cancelled` announcement; both
refusal kinds (`disabled`, `accepts`) are covered by one parametrised test. `lastOverId` is left as it was, so the gap
fallback still lands at the last place shown (pinned by its own test). The origin column always accepts, so a card
never cancels over its own column; a column with an empty box (hidden) never matches. The check reads the columns
through a ref refreshed each render, so the stable `useCallback` sees the current `columns`. With no target the lit
section header is cleared. No API change: a patch-level fix. No findings.
