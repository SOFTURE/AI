# Plan: marketing-kit-sound-tempo

## Approach
Add the pitch choice and the sound tempo filter next to the clip tempo (`tempo.ts`), carry `tempo`/`pitch` on a sound
effect (schema, plan, cue) and on the film's music, and apply them where the sound is already re-encoded: the cue's
chain in the film's mix and the music track's filter chain. The render and the draft ask `findTempoStretch` only when
something has a tempo.

## Phases
1. **Sound tempo, test-first.** `sound-tempo.test.ts`: the filters (keep, follow, tempo 1 none), `stretchAudio` with
   `follow`, the schema (bounds, absent), the plan (a whoosh at 1.5 lasts 1 / 1.5 of its file, ducking unchanged, no
   tempo keys at 1), the mix arguments (stretch before trim, tempo 1 identical), the music arguments (tempo 1
   identical, keep and follow); with ffmpeg: a 2 s tone at 1.25 keep and follow is 1.6 s, 440 Hz kept vs 550 Hz.
   The render and the draft pass the music's and the cues' tempo (a fake-provider draft run reads the arguments).
2. **Release.** Config schema, README, CHANGELOG 0.71.0, version bump, deploy dev range.

## Done when
- New tests green, related suites unchanged; typecheck, ESLint, language gate, build, CI green; 0.71.0 released.

## Progress
- [x] 1 Sound tempo, test-first (23 tests in `sound-tempo.test.ts`; marketing-kit suite 2305 passed)
- [x] 2 Release (CHANGELOG 0.71.0, version bump; published by auto-release after the merge)
