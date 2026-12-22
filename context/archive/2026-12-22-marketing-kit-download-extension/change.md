---
change_id: marketing-kit-download-extension
title: "marketing-kit: a downloaded clip gets a video extension from a fixed list"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A downloaded clip keeps its URL's extension (`getDownloadPath`), and ffmpeg picks some demuxers by extension: a
playlist saved as `.m3u8` is opened as one, with what that format may reference. A downloaded clip should only ever
be read as a video file. Part of the package review in #1876.

## Context
- `getDownloadPath(url, dir)` (`src/footage/paid.ts`) names the copy `<sha256 prefix><URL extension or .mp4>`;
  `findLocalSource` and `prepareFootage` use it, ffprobe and ffmpeg open the copy.
- ffmpeg's playlist demuxer needs a playlist extension (or a playlist content type, which a file has not); a video
  extension leaves the copy to the video demuxers.

## Scope
- `getDownloadPath` keeps the URL's extension only when it is `.mp4`, `.mov`, `.m4v`, `.webm` or `.mkv`, else `.mp4`.
- README: a downloaded clip's extension; a film's local `clip.source` paths are read as they are and must come from
  a trusted source.
- CHANGELOG, patch version 0.77.1 (0.76.3 before master took 0.77.0).

## Decisions (auto)
- No `-protocol_whitelist`/`-format_whitelist` on the kit's ffmpeg calls: they are many (probe, normalize, audio,
  render) and some read local helper files in other formats; the fixed extension closes the downloaded-file path,
  and local paths are the caller's (README note).
- A copy already downloaded under an old name is fetched again under the new one once; nothing else changes.

## Notes
- research skipped: the download path was researched for the 0.76.1 change; the playlist behaviour was checked with
  ffprobe on a generated playlist before the plan.
- frame skipped: the finding names the gap and its fix.
