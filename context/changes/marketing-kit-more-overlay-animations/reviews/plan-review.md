# Plan review: marketing-kit-more-overlay-animations

Verdict: proceed with two fixes applied to the plan.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A sticker's pop and the draft's scale must turn about the badge's centre, or the draft's pop drifts from the render's. | Accepted: both use the badge box as the motion's card (`getDraftMotion` card, CSS `transform-origin: 50% 50%`). |
| 2 | Warning | A progress mark outside the one-at-a-time rule could stack with a date stamp in the same corner. | Accepted: it is refused on the box of anything that shows with it, titles included, and two progress marks never show at once. |
| 3 | Suggestion | `list_tick` could reuse `list`; a separate moment lets a preset give the tick its own ding. | Kept as planned. |
