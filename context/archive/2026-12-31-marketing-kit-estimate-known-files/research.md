# Research: marketing-kit-estimate-known-files

## What the estimate does per clip (`src/footage/paid.ts`, `probe.ts`)
- `probeFootage`: one `ffprobe -show_streams -show_format` process per clip, in turn. The estimate reads only
  `probe.duration` from it (`getTrimmedDuration`, `findFootageProblems`).
- A talking clip: `getClipCacheKey` → `hashFile`, one streamed read of the whole file, to find its transcript and
  cleaned voice in the cache.

## Measurements
| where | clips (talking) | `estimateFootageFilm` |
| --- | --- | --- |
| adopting app, production | 13 (0) | 13.1 s and 19.5 s |
| adopting app, production | 25 (0) | 19.3 s |
| adopting app, production | 20 (2) | 23.3 s |
| adopting app, production | 24 (24) | 13.6 s |
| cloud container, 24 generated 1080p h264 clips, 477 MB | 24 (24) | probes 1.5 s (65 ms each), hashes 0.45 s |

- ffprobe reads 0.8 MB of a 29 MB clip (strace), so the server's second a clip is process start and stream analysis
  on a loaded host, not the disk. The local time does not reproduce the server's; the units of work do.
- A caller that stores the probe's length and the file's SHA-256 can hand both over: 24 processes and 24 file reads
  become none.

## Risks
- A stale fact prices the wrong length or finds the wrong cache entry. The option's contract: the facts belong to
  the exact file the clip names; the caller owns that. The file must still exist (the check stays).
- `findFootageProblems` reads only the duration (and the clip's tempo): it works on a known length unchanged.
