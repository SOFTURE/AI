# Plan review: marketing-kit-keyword-side-and-caption-yield

Verdict: proceed.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A side keyword measured with the estimate could wrap differently in the render's fonts. | Accepted: `getSideTextLayout` wraps in the measured fonts in both paths; the height keeps room for two lines. |
| 2 | Warning | A caption event split by a window could leave a sliver that flashes. | Accepted: pieces shorter than 0.01 s are dropped. |
| 3 | Suggestion | A punch-in draws nothing on the captions. | Accepted: `captions_yield` is refused on it. |
