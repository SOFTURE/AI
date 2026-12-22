# Plan: marketing-kit-cover-people

## Approach
One phase, tests first against a reference and fixtures. `people.ts` (network, detector), `cover-people.ts` (boxes on
the cover, coverage, detail, choice), a small hook in `renderPhotoCover` (people found before the position is resolved;
`auto` resolves from the checks; the result carries `people`).

## Phases
### Phase 1: people on the cover
- Tests: the forward pass against the ONNX reference; three people found low, three high, none on a sky, EXIF
  orientation applied; decoding, IoU, suppression; boxes on the cover (crop, cut, too little in view, speck);
  covered by any shared pixel; clear and auto choices (quietest clear, fewest pixels, ties); detail flat vs striped;
  `renderPhotoCover`: no people unless asked, `lower` covers the low group with `top` clear, `auto` draws `top` above
  the heads, `auto` draws `lower` for the high group, given people skip the detector, every position covered, layouts
  with their own place, an unknown position, a glyph the font lacks under `auto`, a missing models folder, a finding
  outside the photo.
- `scripts/yolox-weights.py`, `models/yolox-nano-416.{json,f16}`, `models/LICENSE-yolox.txt`, NOTICE, README,
  CHANGELOG, 0.79.0.
- Done when: the kit's tests, typecheck, lint and the language gate pass.

## Progress
- [x] Phase 1: people on the cover (tests first; 3560 passed in tools/marketing-kit and tests/repo, typecheck and lint
  green; the one red suite, tests/repo/deploy-workflows, needs ssh-keygen, absent in this container, and passes in CI)
