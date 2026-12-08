# Plan review: marketing-kit-sayable-word-remap

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Importing `toSayableWord` from `captions.ts` into `edl.ts` would add a second edge to the existing `captions` → `edl` import. | Warning | Accepted: the helper moves to `words.ts`, which `edl.ts` already imports. |
| 2 | Overlay word lookups (`at_word`, list `item_words`) read `remapWords` too and now see the capped end. | Suggestion | Accepted: they anchor on starts, which never move. |
