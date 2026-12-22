# Plan: marketing-kit-segment-gate

## Approach
One phase, TDD with real ffmpeg on the generated room with claps the level's tests already use: the gate's schema and
filter, the threshold from window peaks, its resolution, the draft and the pipeline log it.

## Phases
### Phase 1: the gate
- Tests first (`segment-level.test.ts`): the filter string (before the gain and limiter, refused unresolved
  threshold), the window log reader, the threshold (median, halfway, off under 9 dB, held in range), the schema bounds
  and default, `diffEdl` lines, the log line; with ffmpeg: the room 0.5 s after each clap lowered by 15 ± 1 dB, the
  claps within 0.5 dB, the music after the segment untouched, the room fading down over a few hundred ms, the gate off
  for steady music, a resolved threshold kept, a match measured through the gate.
- `segment-level.ts`, `edl.ts`, `draft.ts`, `pipeline.ts`, `index.ts`; CHANGELOG, version, deploy range, schema.
- Done when: the marketing-kit and deploy tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the gate (tests first; segment-level, edl, render tests, typecheck and lint green locally)
