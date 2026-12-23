# Implementation review: marketing-kit-speech-noise-seed

Verdict: approve.
- All six `anoisesrc` sources carry `seed=${NOISE_SEED}`; none is left on ffmpeg's random default.
- The constant's comment records the measured margin and the issue, so a future change of the seed or the detector
  knows what to re-measure.
- The wind and engine tests now assert no segment at all; with the worst step at 0.19 that cannot fail by chance.
- The speech tests still hear speech with the seeded wind; the near-silence test is unchanged in meaning.
- Test-only: no published file changes, so no CHANGELOG entry and no release.
