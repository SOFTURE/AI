---
change_id: marketing-kit-draft-kept-work
title: "marketing-kit: a second draft of a cut keeps the work the first one did"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-draft-kept-work
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
A footage draft made again in the same build folder repeats only the work whose inputs changed: the picture's pieces,
each clip's extracted sound, its stretched sound and the measured jump cuts are taken from the run before when their
command and their input files' bytes are the same.

## Context
- Measured in an adopting app (2026-12-27 to 2026-12-31, 37 drafts): a draft of a 95 s cut with 46 cuts takes 5 to 8
  minutes on its one-processor worker, and most drafts are a second or later draft of the same cut after a change of
  a text, a caption or the sound.
- Reproduced locally on one core with real ffmpeg (24 clips, 47 cuts, 94 s, a second draft of the same cut, 148 s):
  the pieces 62 s, the join 27 s, each clip's sound measured and extracted again 18 s, the jump cuts' frames 7 s.

## Constraints
- The draft's picture and sound stay the same, bit for bit where ffmpeg is deterministic: kept work is the very file
  the same command wrote before.
- A key is the content of the whole input: the command's arguments and the SHA-256 of every file it reads. Never a
  time or a file's date.
- Without the new options nothing is kept across runs but each clip's sound in the build folder, which the kit
  already owns.
- Minor release (0.85.0): new optional fields.

## Notes
- `frame` skipped: the cost is measured and the cause read from the code (research.md).
- No issue: the owner's order for this adopting app is to fix package gaps directly.

## Done
- `tools/marketing-kit/src/footage/kept-work.ts`: keys by content (arguments, SHA-256 of files), notes, kept files.
- `renderFootageDraft`: `keptPiecesDir` and `keptPiecesMaxBytes` keep the picture's pieces between drafts, each
  verified by its SHA-256 when taken; `piecesKept` in the answer. Keeping never fails a draft.
- `prepareClipSounds` and `applyClipTempos` start no ffmpeg for a clip whose source and arguments did not change;
  `chooseCutTransitions` keeps each jump cut's measure in `keptFile`.
- Tests with real ffmpeg compare frames and count runs. marketing-kit 0.85.0 (minor), released after the merge.
