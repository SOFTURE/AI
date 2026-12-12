---
change_id: frames-past-video-end
title: "marketing-kit: extractFrames survives a frame past the end of the video stream"
status: archived
roadmap_item: null
branch: claude/frames-past-video-end
created: 2026-12-12
updated: 2026-12-12
archived_at: 2026-12-12
---

## Intent
`extractFrames` answers a result for every clip it can probe: a frame time that lands past the last picture of the
clip's video stream falls back to the clip's first picture, and a frame that still cannot be written is an
`{ ok: false, error }` naming the file, never an exception. Only an abort rejects, as documented.

## Context
- Found in an adopting app's worker: a 0.11 s phone clip whose container (its sound) runs past its only picture. The
  frame times come from the container's duration, so a frame at 0.095 s seeks past the video's end. ffmpeg 7+ exits
  234 ("Could not open encoder before EOF", "Nothing was written into output file"); `runFfmpeg` throws, the throw
  escapes `extractFrames` and the app's whole tagging job failed on every run, so no later clip was tagged.
- ffmpeg 6 exits 0 on the same seek but writes no file ("Output file is empty"), so `extractFrames` answered a frame
  whose JPG does not exist and the caller failed reading it.

## Scope
- `tools/marketing-kit/src/footage/frames.ts`, its tests, CHANGELOG, patch release 0.63.1.
- Out of scope: the adopting app's own guard around the call.

## Decisions (auto)
- Fall back to the first picture (`-ss 0`), once per sheet: a later frame that also fails reuses nothing and is left
  out, so the sheet holds no duplicate of the first picture. Simpler than probing the video stream's own duration,
  which phone files often leave out.
- A frame counts as written only when its file exists after ffmpeg exits 0 (ffmpeg 6).

## Notes
- research and frame skipped: the failure is reproduced with a fixture (one picture, 0.2 s of sound) on ffmpeg 6.1 and 9.0.

## Done
`extractFrames` takes a frame it cannot write (ffmpeg 7+ throws, ffmpeg 6 writes no file) at 0 s instead, once per
sheet, leaves later failures out, and answers `{ ok: false, error }` when even 0 s fails; only an abort rejects. Tests:
mocked ffmpeg for every branch, real ffmpeg on a fixture of one picture and 0.2 s of sound. CHANGELOG, 0.63.1.
