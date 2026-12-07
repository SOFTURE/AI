# Plan: theme-notion-voice-recorder

## Approach
- `src/notion/voice-recording.ts` (plain): format choice, constraints, refusal names, level, time, microphone list and
  the remembered choice.
- `src/notion/voice-media.ts` (plain): `VoiceRecorderMedia` (microphone, enumerate, `isTypeSupported`, a recorder that
  hands over one blob, a level reader on an `AnalyserNode`, object URLs, `localStorage`, the clock) and
  `createBrowserVoiceMedia()`.
- `src/notion/VoiceRecorder.tsx` (client): phases idle, opening, countdown, recording, stopping, recorded, sending,
  sent, send_failed, problem; a 100 ms tick reads the level and the clock; the app's `onSend(take, { signal,
  onProgress })`.
- Copy `en.voiceRecorder`; exports; README section and component list; gallery case; parity fixture; `gallery.png` in
  the four projects; CHANGELOG 0.57.0 and the version with the lockfile.

## Phases
### Phase 1: the recorder (test-after for the component, TDD for the helpers)
- Done when: the theme suite and `tests/repo/themes.test.ts` pass; typecheck, ESLint, the language gate; the gallery
  spec passes in the four projects with axe.

## Progress
- [x] Phase 1: the recorder (`npx vitest run themes/theme-notion tests/repo/themes.test.ts`: 84 files, 1825 passed;
  VoiceRecorder.tsx 99.5 % lines, 96.3 % branches; `gallery.png` refreshed in the four projects with Chromium 1243, the
  gallery spec passes with axe)
