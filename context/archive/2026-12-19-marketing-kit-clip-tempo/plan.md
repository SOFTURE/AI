# Plan: marketing-kit-clip-tempo

## Approach
Stretch at normalize (picture `setpts` before `fps`, sound `rubberband`/`atempo`, output `-t` the played length), make
`PreparedClip.duration` played seconds, keep every paid step on the source's seconds, and turn `transcribeFootage`'s
answer into played seconds (`applyClipTempos`: words scaled, speech stretched). Range isolation cuts from the stretched
sound under its own key.

## Phases
1. **Tempo, test-first.** `tempo.test.ts`: helpers, the normalize arguments (tempo 1 identical), the cache key, the
   problems, `findTempoStretch`; with ffmpeg: a 10 s synthetic clip at 1.25 is 8 s on both streams within a frame,
   30 fps, 440 Hz kept, for `rubberband` and `atempo`; `prepareFootage`, `transcribeFootage` (source charges, scaled
   words, stretched speech, cache reused at another tempo, dry run, placeholder); `isolate-ranges.test.ts`: ranges of a
   tempo clip.
2. **Release.** Schema, README, CHANGELOG 0.70.0, version bump, deploy dev range.

## Done when
- New tests green, the related suites unchanged; typecheck, ESLint, language gate, build, CI green; 0.70.0 released.

## Progress
- [x] 1 Tempo, test-first (30 tests in `tempo.test.ts`, 1 in `isolate-ranges.test.ts`)
- [x] 2 Release (CHANGELOG 0.70.0, version bump; published by auto-release after the merge)
