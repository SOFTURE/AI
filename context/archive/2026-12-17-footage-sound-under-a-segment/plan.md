# Plan: footage-sound-under-a-segment

## Approach
Add `EdlBed` and the optional `bed` field to `EdlSegment` and `edlSchema`; `validateEdl` checks it like `audio`
(clip, end, length); `diffEdl` adds one line when it changes. `buildSpeechArgs` treats a segment's sound as layers:
its sound span, the picture's own sound when `ownVolume > 0`, and the bed at `volume`, mixed with one `amix` (the
existing two-layer strings stay identical); the cross-fade mode reads the bed on half the fade like the others.

## Phases
1. **EDL and speech track, test-first.** `edl.test.ts`: a bed reads, a volume over 1 is refused, its clip, end and
   length are checked, it adds no words, the diff names it. `render.test.ts`: the exact graph for a bed alone, three
   layers, the cross-fade mode, and real ffmpeg writing a bedded track exactly as long as the cut.
2. **Release.** CHANGELOG 0.64.0, version bump.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.64.0 released.

## Progress
- [x] 1 EDL and speech track, test-first (6 new tests red before, green after; render + edl 61 passed on ffmpeg 6.1)
- [x] 2 Release (CHANGELOG 0.64.0, version bump; published by auto-release after the merge)
