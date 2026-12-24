# Plan: marketing-kit-loudness-spans

## Approach
Add `spans` and `audioStream` to `measureSoundLoudness` and `buildSoundLoudnessArgs` (`segment-level.ts`), keeping the
one-span and no-span arguments byte for byte.

## Phases
1. **Spans and stream, test-first.** `loudness-spans.test.ts`: the arguments with no span, one span (alone and as a list
   of one), two spans (`aselect` joined), `audioStream`; refused spans (reversed, empty, negative, NaN); `spans: []`
   answers null without ffmpeg; `span` with `spans` throws naming the step; with ffmpeg: two voice spans with a louder
   room between them measure as one span within 0.5 LU while the whole file measures lower, two streams 12 dB apart.
2. **Release.** CHANGELOG 0.82.0, version bump, exported types, deploy dev range.

## Done when
- New tests green and failing on 0.81.0; the footage suites unchanged; typecheck, ESLint, language gate, CI green;
  0.82.0 released.

## Progress
- [x] 1 Spans and stream, test-first (10 tests, 9 fail on 0.81.0; `tools/marketing-kit/src/footage/` 1675 passed)
- [x] 2 Release (CHANGELOG 0.82.0, version bump, exports, deploy dev range; published by auto-release after the merge)
