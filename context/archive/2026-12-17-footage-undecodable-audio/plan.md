# Plan: footage-undecodable-audio

## Approach
`readFootageProbe` finds the first audio stream with a codec name; `hasAudio` is true only when there is one, and
`audioStream` is its position among the audio streams. A helper `getAudioMap(probe)` answers `0:a:<audioStream ?? 0>`;
`buildNormalizeArgs` and the three clip-sound builders map it instead of `0:a:0`. A clip without a decodable stream
already takes the silent path (`hasAudio: false`).

## Phases
1. **Probe, maps and tests, test-first.** `probe.test.ts` (or the existing probe tests): an undecodable first audio
   stream gives `hasAudio: true, audioStream: 1`; only undecodable streams give `hasAudio: false`; an ordinary clip
   `audioStream: 0`. `normalize.test.ts` and `clip-sound.test.ts`: the builders map `0:a:1` for `audioStream: 1` and
   still `0:a:0` without it. Real ffmpeg (`runIf`): the patched fixture normalizes and its clip sound is written with
   the second track's sound; the fixture with only the patched track normalizes with silence.
2. **Release.** CHANGELOG 0.63.3, version bump.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.63.3 released.

## Progress
- [x] 1 Probe, maps and tests, test-first (9 of 10 new tests red before, incl. the real-ffmpeg fixture that reproduces "no decoder found for: none"; marketing-kit 2175 passed on ffmpeg 6.1; typecheck and ESLint clean)
- [x] 2 Release (CHANGELOG 0.63.3, version bump; published by auto-release after the merge)
