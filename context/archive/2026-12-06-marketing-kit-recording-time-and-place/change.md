---
change_id: marketing-kit-recording-time-and-place
title: "marketing-kit: the probe reads when and where a clip was shot, and a place lookup names the spot"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-12hm3z
created: 2026-12-06
updated: 2026-12-06
archived_at: 2026-12-06
---

## Intent
The footage probe keeps a clip's recording time (local, with its offset when the file has one) and its position
(latitude, longitude, altitude) from the container's tags, for iPhone, Android and camera files, and a small place
lookup turns a position into a place name through a reverse geocoder (OpenStreetMap Nominatim by default), cached by
rounded position and limited to one request a second.

## Context
An adopting app writes voiceover scripts from its clips' facts ("the airport at 4 a.m.") and needs the time and the
place of each clip. Today `readFootageProbe` reads `-show_streams -show_format` but keeps only stream facts:
`format.tags` (`creation_time`, `com.apple.quicktime.creationdate`, `com.apple.quicktime.location.ISO6709`, Android's
`location`) are dropped. No `@softure-ai/*` package does reverse geocoding. Nominatim's usage policy
(https://operations.osmfoundation.org/policies/nominatim/): at most one request a second, an identifying user agent,
results cached; bulk geocoding is not allowed.

## Constraints
- Additive: `FootageProbe` gains an optional `recording`; existing callers and fixtures keep compiling.
- No test calls the network: the geocoder takes an injected `fetch`, the lookup an injected geocoder and clock.
- Odd or missing tags never fail a probe: they read as unknown.

## Decisions (auto)
- `recording` is optional on `FootageProbe`, so apps' probe literals keep compiling.
- The shot time keeps the file's own offset; `creation_time` alone is UTC.
- Cache by position rounded to three decimals (about 110 m); misses cached, failures not.

## Notes
- research skipped: the findings were gathered in the adopting app's change (format tags dropped by `readFootageProbe`, Nominatim's policy, no package geocodes) and are in Context.
- frame skipped: the need is a missing fact of the probe, not a disputed problem.

## Done
The footage probe reads when a clip was shot (local time with its offset from an iPhone, else UTC), where (latitude,
longitude, altitude) and on what device, from the container's tags; `createPlaceLookup` with
`createNominatimGeocoder` names a position within Nominatim's usage policy (one request a second, cached by rounded
position, an identifying user agent). Locked by `recording.test.ts` (ffprobe on ffmpeg-made MOV and MP4 fixtures) and
`place.test.ts`. Released as marketing-kit 0.52.0.
