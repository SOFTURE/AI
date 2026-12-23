# Plan review: marketing-kit-caption-sentence-break

Verdict: approved with one fix applied.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Warning | A word without `sentence` next to one with it must not count as a break, or a filler-free remap of an app that tags only some words would cut cards at random. | Applied: ids break only when both words carry one; punctuation still breaks. |
| 2 | Suggestion | `text-ink.ts` and `compose.ts` read `getFootageCaptionChunks` too: no extra wiring needed, the film carries the key. | Noted, no change. |
| 3 | Suggestion | `deploy`'s devDependency range on the kit must widen with the minor bump (repo test). | In phase 2. |
