---
change_id: footage-speakers
title: "marketing-kit: local speaker recognition (CAM++ in TypeScript)"
status: archived
roadmap_item: null
branch: claude/marketing-kit-speakers
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
An adopting app needs to know who speaks in each clip with speech: how many voices, and whether one of them is a
known voice (the app's owner, a known companion), measured from the sound, for free and inside its worker. The kit
gains `findVoices(file, { segments, workDir })` (voices with seconds, windows and an embedding) and
`matchVoice(embedding, profiles)` (`same`, `other` or `unsure`).

## Context
- The voice activity detector (0.65.0) gives the speech segments; nothing says whose speech it is.
- No runtime fits the shared worker image (`onnxruntime-node` ~300 MB, `onnxruntime-web` ~150 MB, the reason 0.65.0
  ported Silero to TypeScript). CAM++ (3D-Speaker, Apache 2.0, VoxCeleb, EER under 1 %) is a convolutional network of
  7.2 M parameters with no recurrence, so it ports the same way.

## Scope
- `src/footage/speaker-embedding.ts` (Kaldi filterbanks, the CAM++ forward pass, float16 weights), `speakers.ts`
  (windows, grouping, matching, the decode), their tests, `models/campplus-voxceleb-16k.f16` (14 MB) with its licence,
  `scripts/campplus-weights.py`, a reference embedding fixture, `index.ts` exports, README section and licence row,
  NOTICE, CHANGELOG, minor release 0.66.0; `tools/deploy` dev range.
- Out of scope: where an app keeps profiles, and what its labels mean.

## Decisions (auto)
- CAM++ over ResNet34 (4x the compute) and TitaNet (its own preprocessing); the export of sherpa-onnx's release, BNs
  folded, weights as float16 (cosine to the float32 ONNX output 0.99997).
- Windows of 1 to 3 s, at most 12 per sound (about 0.7 s of CPU per second of speech in Node 22): a long clip costs
  about 25 s at most. Shorter segments are not heard (reported as `unheardSeconds`).
- Thresholds from real recordings of three people (calibration only, nothing kept): one person's voices 0.52 to 0.78,
  two people's up to 0.39, window pairs noisier. `sameFrom` 0.5, `otherBelow` 0.3, `mergeFrom` 0.3 (average linkage);
  in between the answer is `unsure`, never a guess.
- Tests use the CC0 spoken fixture of 0.65.0 and a deeper second voice made from it by ffmpeg at test time.

## Notes
- research and frame skipped: the model choice was measured here (runtime sizes, compute per second, the ONNX
  equality, separation on real and synthetic voices).

## Done
`findVoices`, `matchVoice` and their steps ship in 0.66.0 with CAM++'s weights. Tests: Kaldi filterbanks equal to
kaldi-native-fbank's, the embedding equal to the ONNX model's, float16 reading, windows, grouping, matching bands, the
fake decode and its cleanup, and on real ffmpeg one voice known again from either half, a different voice told apart,
and a two-voice conversation split into the profile's voice and another.
