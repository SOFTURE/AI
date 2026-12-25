# Plan: marketing-kit-audio-fingerprint

## Approach
A new module `footage/audio-fingerprint.ts` with `buildAudioFingerprintArgs` and `fingerprintAudio`, exported from the
package root; nothing else changes.

## Phases
1. **Fingerprint, test-first.** `audio-fingerprint.test.ts`: the arguments (first stream, a chosen stream, refused
   indexes); without ffmpeg: a binary that cannot start, an aborted signal; with ffmpeg: the value's shape and length,
   the same AAC stream as m4a, wrapped in a black video (`-c:a copy`) and remuxed into mov share one fingerprint,
   another tone differs, the second of two audio streams, a video without sound and an unknown index answer
   `no-audio-stream`, a text file and a missing file answer `unreadable`, an abort during the decode rejects.
2. **Release.** CHANGELOG 0.83.0, version bump, exports, deploy dev range.

## Done when
- New tests green (they cannot run on 0.82.0: the module is new); typecheck, ESLint, language gate, CI green; 0.83.0
  released.

## Progress
- [x] 1 Fingerprint, test-first (16 tests pass with ffmpeg 7 in the session)
- [x] 2 Release (CHANGELOG 0.83.0, version bump, exports, deploy dev range; published by auto-release after the merge)
