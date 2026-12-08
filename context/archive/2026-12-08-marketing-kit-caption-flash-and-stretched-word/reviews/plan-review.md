# Plan review: marketing-kit-caption-flash-and-stretched-word

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Capping words only in the spans would leave the card joined with the next words (no silence seen). | Critical | Accepted: the cap is applied before chunking, in `getFootageCaptionChunks`. |
| 2 | The render's highlight tweens address every card by index; a dropped card would leave tweens on missing elements. | Warning | Accepted: a lost card's word list is empty and the loop skips it. |
| 3 | An app describing the draft's frames must drop the same card. | Suggestion | Accepted: `isCaptionLostToYield` is exported for it. |
