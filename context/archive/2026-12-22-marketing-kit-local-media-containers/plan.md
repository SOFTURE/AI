# Plan: marketing-kit-local-media-containers

## Approach
One phase, tests first.

## Phases
### Phase 1: local media read only as listed containers
- Tests first (`local-media.test.ts`): a DASH manifest, an ffconcat list and an HLS playlist naming a real local
  segment, saved as a clip, a music file and a recording, are refused by `probeFile`, `probeAudio`,
  `inspectRecordingFile` and `measureAudioQuality`; listed containers still read; `runFfprobe` refuses a URL.
  `voice-recording.test.ts`: the measurement arguments carry the guard; a picture is `unreadable`.
- Code: `runFfprobe` guard and `formats`, the two container lists, the callers; exports, README, CHANGELOG 0.77.4,
  version and lockfile entry.
- Done when: the marketing-kit tests, typecheck and lint pass.

## Progress
- [x] Phase 1: local media read only as listed containers (73cd7e7; marketing-kit suite 2449 passed, 191 skipped; typecheck and lint green locally)
