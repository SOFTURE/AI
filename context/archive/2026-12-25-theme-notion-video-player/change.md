---
change_id: theme-notion-video-player
title: "theme-notion: a VideoPlayer with its own controls and marks on the timeline"
status: archived
roadmap_item: null
branch: claude/theme-notion-video-player
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`VideoPlayer`: a video that plays inline (`playsinline`, never a fullscreen takeover) with the theme's own controls: play
and pause, a timeline to drag and tap, the time and the length, a step back and forward, marks on the timeline at given
seconds (a tap jumps there), a slot for the app's actions beside the controls and a slot under the video for the app's
load message; space and the arrow keys on a desk; touch-sized controls below `md` and the screen's safe areas.

## Context
- An adopting app reviews drafts of short vertical videos on a phone and pins notes to seconds of a draft; the
  browser's own controls cannot show marks or carry an action, and the theme had no video player.
- The app keeps its own load-retry rules (a retry after a delay, a report to its server): the player hands the app its
  `<video>` element (`videoRef`) and its load events, so the rules wrap the player instead of living in it.

## Constraints
- Tokens only; texts through the message layer (`notionMessages.en.videoPlayer`, `messages` prop).
- Works in iOS Safari and an installed PWA: `playsInline`, `touch-action: none` on the timeline only (the page still
  scrolls around it), pointer capture for a drag.

## Notes
- `research` and `frame` skipped: a new composition with no existing code to change; the need and its shape come from
  the adopting app's roadmap item.
