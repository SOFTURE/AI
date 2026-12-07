# Plan: marketing-kit-voice-pictures

## Approach
- `src/footage/voice-pictures.ts`: `findVoiceBreaks`, `planVoicePictures`, `VOICE_PICTURE_PACE`, `PHRASE_GAP_SECONDS`.
- `src/footage/motion-measure.ts`: `buildMotionArgs`, `parseMotionLog`, `toMotionProfile`, `measureFootageMotion`,
  `findSteadiestStart`.
- Exports in `src/index.ts`, CHANGELOG 0.55.0, version bump with the lockfile and the deploy tool's accepted range.

## Phases
### Phase 1: planner and measure (TDD)
- Tests: breaks of punctuation, pauses, quotes and dashes; a comma-cut two-clip sentence; three clips only on phrase
  breaks, each at least the shortest shot; word-edge fallback; footage caps; one long shot; fewer clips for a short
  stretch; clips played in turn; a cut where the footage ends; steadiest and clear windows; another pace; the log
  parser, the profile, a fake ffmpeg run and a real ffmpeg run on a clip that shakes then stands still.
- Done when: both files at 100 % statements and branches; typecheck and lint clean.

## Progress
- [x] Phase 1: planner and measure (`npx vitest run tools/marketing-kit/src/footage/voice-pictures.test.ts
  tools/marketing-kit/src/footage/motion-measure.test.ts --coverage`: 24 passed, 100 % statements and branches of both
  files; `npm run typecheck` clean; eslint clean)
