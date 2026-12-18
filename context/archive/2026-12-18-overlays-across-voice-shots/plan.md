# Plan: overlays-across-voice-shots

## Approach
`findShotSpan` takes the voice's sentences for a text overlay; a shot break whose cut lies inside the sentence of every
cut crossed so far is crossed, any other stops the overlay with the voice's reason added. The same walk with no end
answers `findOverlayRoomEnd`, so an app's own "until the shot ends" agrees with the resolver.

## Phases
1. **Walk, test-first.** `overlays.test.ts`: a list across two cuts in one sentence, refusals between sentences and
   under a second sentence, picture-bound kinds, moved captions, panels, split, the frame tolerance, the room end.
2. **Release.** README, CHANGELOG 0.68.0, version bump, deploy dev range.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.68.0 released.

## Progress
- [x] 1 Walk, test-first (36 tests in `overlays.test.ts`)
- [x] 2 Release (CHANGELOG 0.68.0, version bump; published by auto-release after the merge)
