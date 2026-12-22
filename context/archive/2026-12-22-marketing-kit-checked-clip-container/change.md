---
change_id: marketing-kit-checked-clip-container
title: "marketing-kit: a downloaded clip is read only as an MP4, MOV, Matroska or WebM video"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
ffmpeg and ffprobe choose a demuxer by the file's content, not only its name, and some demuxers read other files or
URLs that the content names. A downloaded clip must only ever be read as a plain video container, whatever its
bytes say and whichever ffmpeg call reads it later. Part of the package review in #1876.

## Context
- `prepareFootage` downloads a URL clip (`downloadClip`) and then many steps read the copy with ffmpeg (probe,
  normalize, sound, isolation, transcription inputs).
- `foundation/speech` reads its inputs with `-protocol_whitelist file -format_whitelist <list>`.
- Checked with ffmpeg 6.1: with `-format_whitelist mov,matroska` a manifest or a concat list saved under a video name
  is refused; a real MP4 and a WebM pass.

## Scope
- Right after the download, the copy is checked and rewritten: ffprobe reads it with `-protocol_whitelist file` and
  `-format_whitelist mov,matroska`; anything else is an `input` failure. ffmpeg, with the same whitelists, copies its
  first video and its audio streams (`-c copy`) into a file the kit's own muxer writes in the same container family
  (`mov` keeps rotation and QuickTime tags, `matroska` for WebM/Matroska). Every later step reads that file.
- The checked copy gets a new name, so a copy downloaded by an earlier version is never read again.
- `downloadClip` refuses a redirect from `https:` to `http:`. `fetch` option docs say what a caller's own `fetch` skips.
- README, CHANGELOG, patch 0.77.2.

## Decisions (auto)
- One check and rewrite at the download, instead of whitelist arguments on every ffmpeg call that may read the copy:
  the later calls are many and also read local files of other formats; the rewritten file is written by ffmpeg's own
  muxer, so its first bytes are a container header, not text a text-based demuxer could match.
- `-map 0:V:0 -map 0:a?`: the picture and the sound; data, subtitle and attachment streams are dropped.
- `mov` output with `-movflags use_metadata_tags`, so the recording time and place tags survive.

## Notes
- research skipped: the download path was researched in the 0.76.1 change; the ffmpeg behaviour was checked with
  crafted files before the plan.
- frame skipped: the finding names the gap and the fix.
