# Plan review: marketing-kit-overlay-center

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | A side text's `box` is its whole room, wider than its card: moving it by the card's step can put the room partly outside the frame. | Warning | Accepted: the room only positions the card, which stays inside the zone; render and draft draw the card from the moved box. Locked by the render/draft test. |
| 2 | Clamping silently instead of refusing could surprise the editor. | Suggestion | Accepted as is: kinds already clamp to the zone (`getCentredLeft`); documented in the schema description. |
