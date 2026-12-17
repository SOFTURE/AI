---
change_id: footage-sound-under-a-segment
title: "marketing-kit: a segment can lay a second sound under its own (EDL `bed`)"
status: archived
roadmap_item: null
branch: claude/footage-sound-under-a-segment
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
An EDL segment may name a sound laid under its own sound, at its own level (`bed: { clip, start, end, volume }`): an
adopting app's sound reel plays a spoken line from a talking clip (the segment's own sound, captioned as usual) while
the reel's music goes on under it, ducked. The speech track of the draft and the render mixes it; no other change for
segments without it.

## Context
- An adopting app cuts "sound reels": every segment takes its sound from one music clip (`audio`, `snd`). It now wants
  one or two spoken lines from talking clips in such a reel, the music ducked under them, captions shown.
- `EdlAudio` carries one borrowed sound and the picture clip's own sound (`ownVolume`), but the borrowed sound is
  always at full level, and the captions come from the borrowed sound's clip (`remapWords` reads `getSoundSpan`). A
  line spoken by the picture clip over ducked music therefore cannot be said with `audio`.
- `buildSpeechArgs` builds the speech track of both the draft (`draft.ts`) and the render (`pipeline.ts`), so one
  builder change covers both and they agree.

## Scope
- `tools/marketing-kit/src/footage/edl.ts` (type, schema, `validateEdl`, `diffEdl`), `render.ts` (`buildSpeechArgs`,
  both cut modes), `index.ts` (type export), their tests, CHANGELOG, minor release 0.64.0.
- Out of scope: isolation (`speech-ranges.ts`: a bed is music, never isolated), captions (a bed adds no words).

## Decisions (auto)
- A separate field rather than a `volume` on `audio`: the segment keeps playing and captioning its own words, which a
  louder or quieter borrowed sound cannot give.
- The bed's span must be as long as the segment (the same 0.05 s tolerance as `audio`), checked by `validateEdl`.
- Layers are mixed with `amix ... normalize=0` like the picture's own sound, so levels are absolute; a segment without
  a bed builds byte-identical arguments.

## Notes
- research and frame skipped: the need is one field over an existing mix in one builder; the shape of `audio` and its
  checks is the precedent.

## Done
`EdlSegment.bed` lays a sound under a segment's own at its level; `validateEdl` checks its clip, end and length;
`diffEdl` reports it; `buildSpeechArgs` mixes it in both cut modes (draft and render alike). Tests: schema, checks,
words (a bed adds none), diff lines, the exact filter graphs, and real ffmpeg writing a bedded track of the cut's
length. CHANGELOG, 0.64.0.
