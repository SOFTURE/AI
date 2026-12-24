# Implementation review: marketing-kit-loudness-spans

Verdict: approved, no open findings.

- Plan drift: none.
- Correctness: without `spans` and `audioStream` the arguments are those of 0.81.0 (`-map 0:a:0`, the same `atrim`);
  `resolveSegmentLevels` and its suite are unchanged and green.
- Tests: 10 new tests, 9 of them fail on 0.81.0 (the one that passes locks the unchanged no-span arguments); the two-span measure and the second stream run through real ffmpeg on synthetic sounds.
- Security, migrations: none touched.
