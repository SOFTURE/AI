# Plan: marketing-kit-audio-recording-probe

## Approach
- `src/footage/voice-recording.ts`: `readRecordingProbe(json)` (ffprobe's streams and format: duration from the format, else
  the stream, else null; sample rate, channels, layout, codec, container, bit rate; a video stream that is not an
  `attached_pic` refuses the file); `buildAudioQualityArgs` (one ffmpeg pass: `aresample=48000`, `asetnsamples` 2400
  samples (50 ms), `astats` per window printed by `ametadata`, then `loudnorm` with `print_format=json`);
  `createAudioQualityReader` (line by line: window peaks and RMS, the last lines for the loudness block, which
  `readLoudnessMeasurement` already parses); `measureAudioQuality`; `findAudioWarnings`; `inspectRecordingFile`.
- Exports in `src/index.ts`, CHANGELOG 0.53.0, version bump with the lockfile and the deploy tool's accepted range.

## Phases
### Phase 1: the audio reader (TDD)
- Tests first: readers on hand-written JSON and stderr (Voice Memos facts, live WebM with no duration, a cover, a
  video, no audio, an odd shape; windows with `-inf`, `nan`, clipped peaks, silence, no windows, no loudness block,
  3000 windows); warning boundaries; ffmpeg-made fixtures in every listed format, a live WebM, an MP3 with a cover,
  quiet, clipped, noisy, silent and stereo takes, a video, a picture, a non-media file, a missing file, an abort.
- Done when: the new tests pass, typecheck, lint, the marketing-kit suite passes.

## Progress
- [x] Phase 1: the audio reader (`npx vitest run tools/marketing-kit/src/footage/voice-recording.test.ts`: 24 passed with ffmpeg 6.1.1; coverage 100 % lines, 92.6 % branches)
