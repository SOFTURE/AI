# Implementation review: marketing-kit-people-detector-faster

Verdict: approved.

- Matches the plan: one phase, the three walks of D1, no API change, no dependency.
- Correctness: the inner-cell bounds (`yEnd`, `xEnd`) are the last rows and columns whose three taps end inside the
  map; maps with no inner cell (1 x 1, 2 x 2, one row or column) fall to the edge walk and are in the test. The edge
  loop of an inner row visits column 0 and the columns from `xEnd`, so no cell is added twice (a doubled cell would
  fail the bit comparison).
- The last addition of each fused sum is stored unrounded and rounded by the float32 store, as the others are by
  `Math.fround`: the same value.
- Tests: bits compared for 45 shapes and three network outputs; the ONNX reference test and the photo tests pass
  unchanged. No duration is asserted.
- Suggestion, not taken: the same treatment for other kernel sizes. The network has none.
