# Implementation review: marketing-kit-draft-kept-work

Verdict: approved.

- Matches the plan's five phases. Beyond it, after a note from the adopting app's coordinator about a small shared
  disk: a kept piece carries a note with the SHA-256 of its bytes and is taken only when they still match; whatever
  fails while keeping (a full disk, a folder that cannot be made, a damaged entry, the run into the folder) falls back
  to drawing the piece as without the folder; `keptPiecesMaxBytes` caps what one draft keeps; notes are written with
  `tryWriteKeptNote`, which removes a note it cannot write.
- Correctness of the keys: a piece's key is its whole argument list (the output's name replaced) plus the SHA-256 of
  every `-i` file; a piece reads no other file (captions, windows and sound are added at the join). A clip sound
  stage's key is the source's bytes plus the stage's arguments, which carry the trim, the channel fold and the gain;
  the shared gain of a clip that does not talk changes its extraction arguments, so it follows the talking clips. A
  jump cut's key is the clip's bytes, the two frames' seconds and the thumbnail's size.
- A run cut short: a piece is written under a part name and renamed, its note written after it; the extraction's
  note is cleared before ffmpeg writes; the stretched sound's note is removed before the stretch. No partial file is
  taken later.
- An input that cannot be read keeps the error the step gave before (ffmpeg names the clip): a failed hash is no key.
- Tests with real ffmpeg: the frames of a draft with kept pieces equal those of a draft without the folder
  (`framemd5`); only the piece of a changed segment is drawn; other bytes under the same path miss; an empty, damaged,
  missing or note-less entry is drawn again; a blocked folder and the size cap still draft. Runs are counted through
  `onRun` and `onMeasure`, never timed.
- A failing piece now runs twice before its error is reported (once into the folder, once as before). Accepted: the
  second run names the failure exactly as today and failures are rare.
- Suggestion, not taken: keeping the join. It depends on the captions, the windows and the sound, which are what
  changes between drafts.
- Added after the adopting app's measurement: hashing every normalized clip on each draft read 1.2 GB for a film of
  24 clips, which cost what the kept jump cuts saved. A prepared clip from the shared normalize cache now carries the
  cache's key (`contentKey`, noted before the stamp and removed with it), and kept steps take it instead of the bytes
  (`createPreparedClipHasher`). The key is content alone: the source's SHA-256 and the normalize settings.
