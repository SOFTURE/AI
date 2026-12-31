# Research: marketing-kit-people-detector-faster

## Findings
- `tools/marketing-kit/src/og/people.ts`, `runConv`: for every output channel, input channel and kernel tap it walks
  the whole output plane once. YOLOX-Nano 416 has 113 convolutions: 82 are 1 × 1 at stride 1, 24 depthwise 3 × 3 at
  stride 1, 6 depthwise 3 × 3 at stride 2, 1 full 3 × 3 (the stem).
- A processor profile of three covers of a 12-megapixel photo (11.07 s): `runConv` 5.60 s, native resvg 3.89 s,
  `readPhotoInput` 0.41 s, garbage collection 0.19 s, nothing else over 0.07 s.
- Each stored sum is `fround(out + weight * input)`: a float32 store rounds the double sum. A walk that adds the same
  products in the same order (input channel, kernel row, kernel column) and rounds after each addition gives the same
  bits whatever the number of passes over the plane.
- Measured, one core, the whole network on the reference input, six runs in one process, variants in turn, four
  rounds: today 1,047 to 1,164 ms on the first run and 964 to 999 ms after it; four input channels per pass for
  1 × 1 and the nine taps of a padded 3 × 3 in one pass over the inner cells: 695 to 719 ms first, 626 to 686 ms
  after. Eight channels per pass: 735 to 784 ms first, 683 to 725 ms after (slower than four).
- 301,665 output values compared bit for bit between the two walks on a random input: equal.

## Options
1. Fewer passes with the same order of additions (above): about a third less time, the same values.
2. Float32 SIMD in WebAssembly, or a native runtime: several times faster, other rounding, so new golden covers and
   changed stored boxes in adopting apps, and a binary to ship. Not within the constraint.

Recommended: option 1.
