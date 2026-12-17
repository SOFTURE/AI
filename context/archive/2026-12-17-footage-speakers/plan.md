# Plan: footage-speakers

## Approach
Extract CAM++'s ONNX tensors in graph order (BN folded) as float16; write Kaldi filterbanks and the forward pass (2-D
ResNet head, TDNN, three dense blocks of context-aware masked layers, transits, statistics pooling, dense layer) in
TypeScript with im2col dot products; cut speech into windows, embed, group by average linkage, match against profiles.

## Phases
1. **Embedding, test-first.** `speaker-embedding.test.ts`: filterbanks equal to kaldi-native-fbank's, the embedding
   equal to onnxruntime's, half floats, weights count.
2. **Voices.** `speakers.test.ts`: windows, grouping, matching, the decode with a fake and real ffmpeg.
3. **Release.** README, NOTICE, licence, CHANGELOG 0.66.0, version bump, deploy dev range.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.66.0 released.

## Progress
- [x] 1 Embedding, test-first (8 tests; cosine 0.9999 to onnxruntime)
- [x] 2 Voices (17 tests; real sound on ffmpeg 6.1)
- [x] 3 Release (CHANGELOG 0.66.0, version bump; published by auto-release after the merge)
