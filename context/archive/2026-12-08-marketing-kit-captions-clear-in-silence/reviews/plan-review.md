# Plan review: marketing-kit-captions-clear-in-silence

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Breaking only in the cutters would still let `balanceCaptionGroups` (`minWords`) glue the two sides back together. | Critical | Accepted: the evening out respects the same break, tested with and without `maxCharacters`. |
| 2 | The evening-out tests placed groups 10 s apart; with the break they would test silences, not evening out. | Warning | Accepted: their fixture words move to one a second. |
| 3 | `compose/compose.ts` (voice films) also calls `captionChunks`. | Suggestion | Accepted: a silence over a second there also ends a card, the same rule; its suite runs. |
