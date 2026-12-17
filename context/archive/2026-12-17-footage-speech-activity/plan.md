# Plan: footage-speech-activity

## Approach
Extract the 16 kHz branch of Silero VAD 6.3's ONNX model into a float32 file; write its forward pass (STFT as a
convolution, four conv+ReLU layers, an LSTM cell, a 1x1 decoder, sigmoid) in TypeScript with its context and state;
cut segments as Silero does; decode with ffmpeg as `sound-map.ts` does.

## Phases
1. **Detector, test-first.** `speech-activity.test.ts`: probabilities equal to onnxruntime's, the segment rules, the
   decode with a fake and real ffmpeg on speech, wind, engine, silence and a second audio stream.
2. **Release.** README, NOTICE, CHANGELOG 0.65.0, version bump, deploy dev range.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.65.0 released.

## Progress
- [x] 1 Detector, test-first (22 tests; real sound on ffmpeg 6.1)
- [x] 2 Release (CHANGELOG 0.65.0, version bump; published by auto-release after the merge)
