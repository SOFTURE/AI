# Plan review: marketing-kit-speech-noise-seed

Verdict: approve. The cause is measured (2.5 % failure rate of `engine-rev` over 200 random seeds), not assumed, and
the fix removes the randomness instead of widening a tolerance. One seed for all fixtures keeps the choice from being
a per-fixture cherry-pick; its margin (worst step 0.189 against the 0.35 lower threshold) is recorded. The stricter
`segments: []` assertion is safe at that margin and catches a real change of the detector. The speech-through-wind
test must still hear speech with the seeded wind; the 20-run check covers it.
