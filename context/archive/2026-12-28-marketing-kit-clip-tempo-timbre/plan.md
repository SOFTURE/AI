# Plan: marketing-kit-clip-tempo-timbre

## Approach
One constant `CLIP_TEMPO_STRETCH = "atempo"` names how a clip's sound is stretched; every clip path uses it instead
of `findTempoStretch`. `getTempoAudioFilter`'s rubberband form becomes `rubberband=tempo=t:channels=together` for the
sounds that keep it. The normalized clip's cache key carries the stretch when the tempo is not 1.

## Decisions (auto)
- D1 `atempo` for clips, not rubberband with channels together: atempo measured best on every metric at 1-1.3.
- D2 Patch release 0.84.2; `@softure-ai/deploy`'s range already accepts ^0.84.0.

## Phases
1. Code and tests (TDD): a real-ffmpeg test of a synthetic stereo voice at 1.1 and 1.25 (every half-octave band
   250-5000 Hz within 0.3 dB of the source) fails on the old stretch (1.77 dB) and passes; cache-key test; filter tests.
2. Docs: README "Clip tempo", CHANGELOG 0.84.2.

## Progress
- [x] Phase 1: code and tests
- [x] Phase 2: README and CHANGELOG
