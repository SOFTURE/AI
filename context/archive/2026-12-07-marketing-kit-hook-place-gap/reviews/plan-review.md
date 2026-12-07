# Plan review: marketing-kit-hook-place-gap

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | The layout runs without the brand's fonts, so it cannot size the gap to the real mark. | Warning | Accepted: a fixed gap in title ems sized for content areas up to 1.5 em; the browser test proves it on a 1.45 em face. |
| 2 | A pixel test on the fixture font alone would pass without the fix (Caveat's marks barely reach the place). | Critical | Accepted: the test also runs with `ascent-override`/`descent-override` in the render and the same `contentArea` in the draft. |
| 3 | The render's card gap was in the place's ems, the draft's in the title's: a card drifted between them. | Suggestion | Accepted: both use the title's size. |
