# Plan: marketing-kit-segment-level

## Approach
One phase, TDD with real ffmpeg on generated sounds (a quiet room with loud claps, steady music): the level's schema
and filter, its place in `buildSpeechArgs`, the match's resolution, then the draft and the pipeline call it.

## Phases
### Phase 1: the segment's level
- Tests first (`segment-level.test.ts`): the filter string (gain, limiter, refused unresolved match), the ebur128 log
  reader, the schema bounds and default, `validateEdl` of a match, `diffEdl` lines; with ffmpeg: -6 dB lands at
  -6 ± 0.5 dB and leaves the next segment alone, a volume of 0.3 plays about 10.5 dB under 1.0, the limiter holds the
  true peak under its ceiling and keeps the track's length, a match lands within 1 LU of the reference's short-term
  max with the true peak under -3 dBTP, the level's own gain adds on top, a silent reference keeps the own gain.
- `segment-level.ts`, `edl.ts`, `render.ts`, `draft.ts`, `pipeline.ts`, `index.ts`; CHANGELOG, version, deploy range,
  schema regenerated.
- Done when: the marketing-kit and deploy tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the segment's level (tests first; segment-level, render, edl, draft, pipeline, schema and deploy tests,
  typecheck and lint green locally)
