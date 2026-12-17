---
change_id: footage-undecodable-audio
title: "marketing-kit: a clip whose first audio stream has no decoder uses its next decodable one"
status: archived
roadmap_item: null
branch: claude/footage-undecodable-audio
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
A clip whose first audio stream ffmpeg cannot decode (a newer phone's spatial audio track, ffprobe shows it with no
`codec_name`) is normalized and its sound extracted from the first audio stream that has a decoder. A clip with no
decodable audio stream at all is treated as a clip without sound (silence), as a silent clip is today. No change for
clips whose first audio stream decodes.

## Context
- Found in an adopting app's worker: a build failed on every attempt at "Normalizing clip c2": ffmpeg exit 234,
  `[aist#0:1/none] Decoding requested, but no decoder found for: none`. The clip (a `.mov` from a 2025 phone) carries a
  spatial audio track first; ffmpeg 6 and 7 have no decoder for it.
- `readFootageProbe` sets `hasAudio` from any stream of type audio; `buildNormalizeArgs` and the clip-sound passes
  (`buildChannelMeasureArgs`, `buildClipSoundMeasureArgs`, `buildClipSoundArgs`) map `0:a:0` blindly.
- Reproduced with a fixture built on the fly: two AAC tracks, the first one's sample entry renamed `apac` and its
  `esds` hidden, so ffprobe lists it without `codec_name` and `ffmpeg -map 0:a:0` exits 234 with the same message.

## Scope
- `tools/marketing-kit/src/footage/probe.ts` (`audioStream`, decodable check), `normalize.ts`, `clip-sound.ts`, their
  tests, CHANGELOG, patch release 0.63.3.
- Out of scope: music beds and voice recordings (`readAudioProbe`, `readVoiceRecordingProbe`), the finished film's own
  passes (`publish.ts`, `loudness.ts`, `speech-ranges.ts`): they read files the pipeline wrote or audio-only files.

## Decisions (auto)
- `FootageProbe.audioStream?: number`: the position among the clip's audio streams (`0:a:N`) of the one the pipeline
  reads; optional, so a probe an app builds by hand (`hasAudio: true`, no `audioStream`) keeps meaning `0:a:0`.
- A stream counts as decodable when ffprobe names its codec (`codec_name` present and not `none` or `unknown`): ffprobe
  leaves the name out exactly when the demuxer maps the track to no codec, which is the case ffmpeg refuses.
- No `NORMALIZE_VERSION` bump: such clips never normalized before, every other clip gets the same arguments.

## Notes
- research and frame skipped: the cause is reproduced byte for byte with a fixture on ffmpeg 6.1 and the fix is local
  to the three argument builders and the probe.

## Done
`readFootageProbe` reads the first audio stream ffmpeg can decode (`audioStream`, `getAudioMap`); normalize and the
clip sound map it, and a clip with no decodable audio stream is silent. Tests: the probe on ffprobe JSON, the argument
builders, and real ffmpeg on a fixture whose first track is renamed `apac` (the incident's exact error before, a
normalized clip and its sound after). CHANGELOG, 0.63.3.
