---
change_id: marketing-kit-audio-fingerprint
title: "marketing-kit: a fingerprint of a file's sound that survives its container"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-audio-fingerprint
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
An adopting app pays a speech-to-text provider once per sound. When the same recording reaches it again inside another
file (an audio recording later wrapped in a video, a remux), the file's bytes differ and the app pays again. The kit
gives the sound an identity that does not depend on the container: `fingerprintAudio`.

## Context
The kit keys its paid cache by the file's bytes (`hashFile`). It has no way to say that two files carry the same audio
stream. Decoding to a fixed PCM format and hashing the samples is enough for copies and remuxes; a re-encode is a new
sound for this purpose.

## Constraints
- New exports only; nothing that exists changes.
- Tests on synthetic sounds only; they fail without the change (the module does not exist on 0.82.0).

## Decisions (auto)
- Recipe: the chosen audio stream decoded to 16-bit mono PCM at 16 kHz, SHA-256 over the samples, streamed (no
  sample is kept in memory); the value carries the recipe (`pcm16k1-sha256:`) so a later recipe never collides.
- 16 kHz mono keeps the decode cheap on long clips (one pass, about 32 kB per second hashed) and is what a speech
  provider hears anyway.
- A missing stream answers `no-audio-stream`, anything else that fails answers `unreadable` with ffmpeg's last lines;
  an abort rejects, as the kit's other ffmpeg runs do.
- Its own spawn instead of `runProcess`, because `runProcess` reads stdout as text.

## Notes
- research skipped: one new function with no callers in the kit.
- frame skipped: a missing building block asked for by an adopting app.

## Done
`fingerprintAudio` and `buildAudioFingerprintArgs` (with `AUDIO_FINGERPRINT_RECIPE` and the result types) give a
file's sound a container-independent identity. Locked by `audio-fingerprint.test.ts` (16 tests: the same AAC stream as
m4a, wrapped in a black video and remuxed into mov gets one fingerprint, another tone another one, the second audio
stream read when asked, no stream, an unknown stream index, a text file, a missing file, ffmpeg that cannot start, and
abort before and during the decode). Released as marketing-kit 0.83.0.
