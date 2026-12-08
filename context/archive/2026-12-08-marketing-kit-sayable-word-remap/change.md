---
change_id: marketing-kit-sayable-word-remap
title: "marketing-kit: a word timed through a silence keeps its place and caption when the cut ends in that silence"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-sayable-word-remap
created: 2026-12-08
updated: 2026-12-08
archived_at: 2026-12-08
---

## Intent
A word the speech-to-text engine timed through the silence after it stays in the film, with its caption, when an
editor cuts that silence away right after the word is said. Today the word is dropped and its caption never shows.

## Context
- An adopting app's draft cut a segment at 44.7 s, just after "Niesamowite." (said 43.0 to about 44.65 s, timed by the
  transcript 43.0 to 46.76 s through train noise). `remapWords` keeps a word by its middle: 44.88 s lay past the cut,
  so the word was dropped and the draft and the render showed no caption while it was said.
- 0.58.0 already caps caption timing with `toSayableWord`, but only after `remapWords` chose the words.
- The draft (`footage/draft.ts`), the render (`footage/pipeline.ts`) and the app all place words with `remapWords`.

## Constraints
- Draft and render agree (both read `remapWords`).
- A word said at a normal pace is placed exactly as before.
- Tests fail without the fix.

## Decisions (auto)
- `remapWords` places each word by `toSayableWord` (its middle and its end); the start never moves.
- `toSayableWord` and its two constants move to `footage/words.ts` (no new import cycle); `captions.ts` re-exports
  them, so the public API is unchanged. Patch release 0.58.1.

## Notes
- research skipped: the cause is measured on the app's draft (Context).
- frame skipped: one placement bug with a clear cause.

## Done
`remapWords` keeps and ends a stretched word by its sayable part. Locked by three tests in `edl.test.ts` (the cut in
the silence keeps the word ending at 1.75 s; the boundary at the sayable middle; a normal word unchanged), the first two
fail on 0.58.0. Released as marketing-kit 0.58.1.
