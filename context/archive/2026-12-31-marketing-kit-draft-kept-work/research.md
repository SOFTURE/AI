# Research: marketing-kit-draft-kept-work

## What a second draft repeats today
- `renderFootageDraft` removes `<buildDir>/draft` and draws every piece again (`assembleDraftInPieces`): one ffmpeg
  run per four segments, each decoding its 1080x1920 clips, zooming and encoding 540x960 at CRF 16. The pieces are
  removed after the join. Nothing of a piece depends on the captions, the overlays' texts or the sound: those are the
  join's. A piece's content is fully stated by its ffmpeg arguments and the files they read.
- `transcribeFootage` (placeholder and cached alike) calls `prepareClipSounds`: per clip one channel measure, for a
  talking clip one loudnorm measure, and one extraction to `<buildDir>/audio/<id>.wav`: up to three ffmpeg runs a
  clip, every run. `applyClipTempos` then stretches every clip with a tempo again.
- `chooseCutTransitions` grabs two frames per automatic jump cut with one ffmpeg run each and removes them.

## Measured (one core, ffmpeg 6.1.1, 24 clips of 3 to 30 s, 47 cuts, 94.3 s, second draft of the same cut)
| Step | Seconds |
| --- | --- |
| pieces | 61.8 |
| join | 26.8 |
| clip sounds (measure, extract) | 17.8 |
| mix | 11.5 |
| jump cut frames (23 cuts) | 7.1 |

## Existing patterns
- `normalize-cache.ts`: entries named by a key of content, written under a temporary name and renamed, hard-linked
  into the build (`linkOrCopy`). `cache.ts`: `hashFile` (streamed SHA-256).

## Risks
- A kept piece from a different command: excluded by keying on the full arguments (the output's name aside) and the
  bytes of every `-i` file.
- A partial file after a crash: written under a temporary name, renamed when ffmpeg succeeded.
- Disk: the kept pieces of one draft only; entries the newest draft did not use are removed after its join.
- Hashing cost: one streamed read per distinct clip file per run (about 0.5 s for 200 MB locally).
