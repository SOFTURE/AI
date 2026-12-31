# Plan: marketing-kit-draft-kept-work

## Approach
One small module, `src/footage/kept-work.ts`: `createFileHasher()` (SHA-256 per path, once per run),
`getKeptKey(parts)`, `readKeptNote(file, key)` / `writeKeptNote(file, key, value)` (a JSON note beside an output,
written under a temporary name and renamed). Three users:

1. **Pieces** (`draft.ts`): `RenderFootageDraftOptions.keptPiecesDir`. For each piece the key is the piece's
   arguments with the output's name replaced, plus the SHA-256 of every file after `-i`. A hit links the entry to
   `pieces/<name>`; a miss runs ffmpeg into `<dir>/<key>.part.mp4`, renames it and links it. After the join the
   entries this draft did not use are removed. `FootageDraft.piecesKept` counts the hits, and a log line says it.
2. **Clip sounds** (`clip-sound.ts`, `pipeline.ts`): `prepareClipSounds` keeps a note `<buildDir>/audio/<id>.kept.json`
   with the source's SHA-256, the channel measure and the loudness measure keyed by their arguments, and the
   extraction's arguments; each stage is skipped when its key matches (the extraction also needs its file).
   `applyClipTempos` keeps the stretched file by the sound's SHA-256, the tempo and the stretch. Always on: the build
   folder is the kit's.
3. **Jump cuts** (`cuts.ts`): `ChooseCutTransitionsOptions.keptFile`: a JSON file of measured differences keyed by
   both clips' SHA-256 and both frame times; a hit starts no ffmpeg. Rewritten with only this run's cuts.

## Decisions (auto)
- D1 Keys hold file bytes (SHA-256), not dates or sizes (the repository's cache rule).
- D2 Pieces and jump cuts are opt-in by a path the app owns (disk and lifetime are the app's); clip sounds are always
  kept, in the folder the kit already writes them to.
- D3 A kept piece is linked into `pieces/`, so the join, its list and a failed run's snapshot are unchanged.
- D4 The piece size stays four segments: a piece's graph counts frames from its own first segment, so a trim in one
  piece leaves the others' keys alone; an inserted or removed segment regroups the later pieces (a miss, never a
  wrong picture).
- D5 Minor 0.85.0; `tools/deploy`'s range widened as the repository test asks.

## Phases
1. `kept-work.ts` with tests (keys, notes, the hasher reading a file once).
2. Pieces: tests with real ffmpeg (second draft of the same cut runs no piece and gives the same frames; a changed
   segment redraws one piece; a changed clip file misses; unused entries are removed; without the option nothing is
   kept).
3. Clip sounds and tempo: tests counting ffmpeg runs through the process hook (second run none; a changed source all).
4. Jump cuts: tests (second run starts no ffmpeg and answers the same; a moved cut measures again).
5. README, CHANGELOG 0.85.0, version, lockfile, `tools/deploy` range.

## Progress
- [x] Phase 1: kept-work
- [x] Phase 2: pieces
- [x] Phase 3: clip sounds and tempo
- [x] Phase 4: jump cuts
- [x] Phase 5: docs and version
