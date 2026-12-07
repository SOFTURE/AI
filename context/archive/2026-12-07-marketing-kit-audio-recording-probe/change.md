---
change_id: marketing-kit-audio-recording-probe
title: "marketing-kit: an audio recording is probed, measured and judged on its own"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-05ymo6
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent
A voiceover recorded on a phone or a laptop (Voice Memos `.m4a`, a browser's `MediaRecorder` `.webm` or `.mp4`, `.wav`,
`.mp3`, `.caf`) can be read by the kit before anything is cut to it: its stream facts, its loudness and peaks, a noise
floor estimate, the time it touches full scale, and the warnings a person should hear about (too quiet, clipped, noisy,
silent; mono is fine). A video is refused.

## Context
An adopting app adds a reel type cut to the owner's recorded voice and stores the recording as an asset. Today
`readFootageProbe` answers `no video stream` for an audio-only file, and the kit measures loudness only inside the cut
(`measureLoudness`, `loudnorm` on the speech track). No `@softure-ai/*` package probes an audio file on its own. A
browser's `MediaRecorder` WebM carries no duration in its header (ffprobe prints `N/A`), so the length must come from
decoding.

## Constraints
- Additive: the footage probe, the music probe (`probeAudio`, which requires a duration and ignores pictures) and their callers are unchanged; the new reader is named for recordings so the two never clash.
- One decode for the measurement, read line by line (a ten-minute take must not be held as text).
- Tests run ffmpeg on fixtures it synthesizes (tones with pauses, noise, silence); no network, no real voice.

## Decisions (auto)
- One entry point `inspectRecordingFile` (probe, measure, judge) plus the pure readers, so an app makes one call and tests
  can feed ffprobe's JSON and ffmpeg's stderr directly.
- Errors carry a `reason` (`unreadable`, `no_audio`, `has_picture`, `no_duration`) besides the sentence, so an app can
  answer each in its own words.
- An album cover (`attached_pic`) is not a picture; any other video stream is.
- Thresholds: under -32 LUFS too quiet; 0.1 s of 50 ms windows at -0.1 dBFS or more clipped; a floor (10th percentile
  of window RMS) over -50 dBFS, or speech (95th percentile) less than 20 dB over it, noisy; digital silence counts at
  -120 dBFS.

## Notes
- research skipped: the findings (the probe's `no video stream`, `loudnorm` already used, MediaRecorder's WebM with no
  duration) were gathered in the adopting app's change and are in Context.
- frame skipped: the need is a missing reader of the kit, not a disputed problem.

## Done
`inspectRecordingFile` reads an audio recording on its own: stream facts (`readRecordingProbe`), quality in one decode read
line by line (`measureAudioQuality`: EBU R128 loudness and true peak, peak, noise floor and speech level from 50 ms
windows, clipped seconds) and warnings (`findAudioWarnings`); a live WebM gets its decoded length, a video is refused.
Locked by `voice-recording.test.ts` (ffmpeg-made m4a, mp4, webm, wav, mp3, caf, an MP3 with a cover, quiet, clipped,
noisy, silent, stereo, a video and a non-media file). Released as marketing-kit 0.53.0.
