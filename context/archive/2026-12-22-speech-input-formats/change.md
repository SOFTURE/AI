---
change_id: speech-input-formats
title: "speech: ffmpeg reads only the input itself, in a known audio or video container"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-qs4k0q
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review (#1876) found that the normalizer lets ffmpeg pick any demuxer for an input and open whatever that demuxer
asks for. An input should be decoded from its own bytes only, in one of the audio and video containers the package
supports; anything else is `speech.unsupported_format`.

## Context
- `createFfmpegNormalizer` decodes the input with `ffmpeg -i file:<path>`; ffmpeg probes the format and the demuxer
  may open further inputs.
- ffmpeg's `-protocol_whitelist` and `-format_whitelist` input options limit the protocols and demuxers of one input.

## Scope
- The decode call passes `-protocol_whitelist file` and `-format_whitelist <containers>` before `-i`.
- Tests: the runner's arguments; with real ffmpeg, a WAV still decodes and a format outside the list is
  `speech.unsupported_format`.
- CHANGELOG entry and a patch release.
- Out of scope: the chunk encoding call, which reads the package's own PCM file with a forced format.

## Decisions (auto)
- Containers: wav, w64, ogg, mp3, mov (mp4, m4a, 3gp), matroska (webm), flac, aac, asf, aiff, amr, caf: the audio and
  video formats an app receives as uploads and recordings.
- Patch release: the API does not change; an input in an unlisted container now fails as unsupported.

## Notes
- research skipped: the finding names the lines and the fix; the ffmpeg options were tried on the container before the plan.
- frame skipped: the problem is a concrete finding with a concrete fix.
