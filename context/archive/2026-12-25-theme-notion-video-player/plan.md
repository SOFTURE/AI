# Plan: theme-notion-video-player

## Approach
A new composition `src/notion/VideoPlayer.tsx` over a plain `<video>`: React state follows the element's events
(`timeupdate`, `durationchange`, `play`, `pause`, `seeked`, `ended`), with an animation frame while playing so the
playhead moves smoothly. The timeline is a `role="slider"` track with pointer capture; marks are buttons in a row above
it. Helpers `formatVideoTime` and `getTimelineSeconds` live in `src/notion/video-time.ts`. Exported from the root,
documented in the README, shown in the gallery, minor version 0.66.0.

## Decisions (auto)
- D1 The load-retry rules stay in the app: the player passes `videoRef`, `onError` and `onLoadedData` through and shows
  an `alert` slot under the video. A retry that reports to an app's server is the app's.
- D2 Time is shown in tenths (`0:03.4`): a note pinned at 3.4 s must read as that second.
- D3 A click on the video toggles play; space toggles everywhere in the player except on a button or a text field (a
  button's own space press stays its own); the arrows step anywhere except in a text field.
- D4 Marks sit in their own row above the track, each a 44 px target below `md`, so a drag on the track never lands
  on a mark.

## Phase 1 (TDD)
- `tests/notion/video-time.test.ts`: formatting (0, tenths, minutes, NaN/Infinity as 0:00.0), the second under a
  pointer (clamped, zero width).
- `tests/notion/VideoPlayer.test.tsx`: play and pause through the button and the video, the time and length from the
  element, step back and forward clamped, keyboard (space, arrows, ignored in a text field and on a button), a drag on
  the timeline seeks, slider keys, marks placed by percent and a tap seeks and calls `onMarkSelect`, the actions and
  alert slots, `videoRef` and the load events passed through, messages override.
- Gallery case, parity fixture, inventory, README, CHANGELOG, visual baselines.
- Done when: the theme's tests, typecheck, lint and the language gate are green and the visual job passes.

## Risks and rollback
- iOS reports `currentTime` late after a seek: the player keeps the asked second until `seeked` arrives. Rollback:
  revert (a new export, nothing else moves).

## Progress
- [x] Phase 1: 10 video-time and 19 VideoPlayer tests pass; theme tests, typecheck, lint, language gate, build and the visual job green on f64edac (PR #2037).
