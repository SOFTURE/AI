# Plan review: marketing-kit-sound-effects

Reviewed against change.md, research.md and the code (`compose.ts`, `pipeline.ts`, `draft.ts`, `overlays.ts`).

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A share of the volume under speech alone cannot hold the 6 dB margin when the app sets a high volume. | Accepted: an absolute cap under speech. |
| 2 | Warning | The draft without `mixLoudness` has no mix step to carry the cues. | Accepted: a premix into `draft/sound.wav`, only when there are effects. |
| 3 | Suggestion | A list overlay's points can share a time (two `item_at` equal); one sound per distinct time. | Accepted. |
| 4 | Suggestion | Copy each library file once into the assets, under a prefix the built-in event names never use. | Accepted: `assets/sfx/fx-<name><ext>`. |

Verdict: ready to implement with the fixes above.
