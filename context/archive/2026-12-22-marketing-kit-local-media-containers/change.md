---
change_id: marketing-kit-local-media-containers
title: "marketing-kit: local media files are read only as listed containers"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Downloaded clips are read only as listed containers (0.77.2), but local media files (a film's local clip, its
`music.file`, a voice recording an app inspects) still go to ffprobe and ffmpeg with every demuxer and protocol
ffmpeg knows. These files can be an app's upload, so they should be read only as a listed container, through the
`file` protocol only. Part of the package review in #1876.

## Context
- `runFfprobe` (`src/footage/probe.ts`) is the one ffprobe call behind `probeFile` (clips, frames), `probeAudio`
  (music, provider answers) and `inspectRecordingFile`; `measureAudioQuality` runs ffmpeg on the recording.
- `checkDownloadedClip` (`src/footage/checked-download.ts`) already opens a download with
  `-protocol_whitelist file -format_whitelist mov,matroska`.
- ffmpeg detects the demuxer over all of them and then refuses one that is not on `-format_whitelist`, so a file
  that passes the check is detected as the same listed demuxer by every later, unrestricted ffmpeg step.

## Scope
- `runFfprobe` always opens through the `file` protocol and takes `formats` (demuxers and a refusal sentence).
- `probeFile` reads `VIDEO_CONTAINERS` (`mov`, `matroska`); `probeAudio`, `inspectRecordingFile` and
  `measureAudioQuality` read `AUDIO_CONTAINERS` (`mp3`, `aac`, `wav`, `ogg`, `flac`, `caf`, `mov`, `matroska`).
- `getInputGuardArgs(formats)` exported for an app's own ffmpeg call; README, CHANGELOG, patch version 0.77.4.

## Decisions (auto)
- Refuse rather than remux local files: the check already fixes the demuxer every later step detects, and a remux
  would change the bytes the transcript and isolation caches are keyed on.
- The audio list matches the accepted music types plus CAF (voice memos); a picture handed in as a recording is now
  `unreadable` instead of `has_picture`.
- The kit's own ffmpeg steps keep their arguments: they read files the check passed or files the kit wrote.

## Notes
- research skipped: the probe and download paths were researched for the earlier #1876 changes; the whitelist
  behaviour (detection first, then refusal) was checked with ffprobe 6.1.1 on a manifest with an MP3 header.
- frame skipped: the finding names the gap and its fix.
