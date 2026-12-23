# Research: marketing-kit-speech-noise-seed

## Findings
- `ffmpeg -h filter=anoisesrc` (6.1.1): `seed <int64> (from -1 to UINT32_MAX) (default -1)`; `-1` draws a new seed
  per run, so every run of the test synthesises different noise.
- Measured with the package's own `getSpeechProbabilities`/`measureSpeechSamples` on the six fixtures' filter graphs,
  seeds 1-200 each (ffmpeg 6.1.1):
  - `engine-rev` (pink, tremolo 45 Hz, bandpass 180 Hz): 11 of 200 seeds give some speech, 5 of 200 (2.5 %) reach the
    1 s clip rule and fail the test; worst step probability 0.839, median 0.277. This is the reported failure.
  - `engine-idle`: no seed reaches speech, but worst step probability 0.912 (median 0.422), one short burst away.
  - `wind`: worst 0.880, never a segment; `gusts`: worst 0.171.
- Seed 192 gives worst step probabilities wind 0.068, gusts 0.036, idle 0.189, rev 0.182: no step reaches even the
  lower threshold 0.35.
- `anoisesrc` draws from `av_lfg` seeded by `seed`, and the colour filters are fixed IIR filters, so a seed gives the
  same signal on every platform and ffmpeg release that keeps the generator.

## Options
1. Fixed seed per `anoisesrc` (chosen): the fixtures are reproducible; the margin is measured, not assumed.
2. Raise the tolerance (`speechSeconds < 1` stays, more fixtures retried): hides the randomness, still flaky.
3. Commit the fixture files: larger repo, and the filter graphs stop documenting what the sound is.
