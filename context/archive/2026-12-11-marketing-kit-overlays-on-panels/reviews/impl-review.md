# Implementation review: marketing-kit-overlays-on-panels

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | The platform safe zone differs top and bottom, so the same card sits at different heights on the two panels of a stack. | Suggestion | Accepted: the safe zone wins over the panel; the test checks each card inside its own panel. |
| 2 | `moveOverlayTo` and the panel shift moved a card's parts in two places. | Suggestion | Fixed: one `shiftOverlay`. |
| 3 | The fitted size uses the width estimate, as every card does; a real font a little wider than the estimate would still fit, the estimate's average running wide. | Suggestion | Accepted: the same measure as every other card's line. |
