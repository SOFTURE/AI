---
change_id: marketing-kit-place-search
title: "marketing-kit finds a place by its name and the local time of a position"
status: archived
archived_at: 2026-12-21
roadmap_item: null
branch: claude/kit-place-search
created: 2026-12-21
updated: 2026-12-21
---

## Intent
An adopting app imports videos from a photo service that strips their position and keeps only UTC. The owner wants to
say where a batch was filmed ("Ha Long Bay") so every clip gets its place and local time. The kit already names a
position (reverse geocoding); it lacks the other direction (a name to a position) and a position's time zone.

## Context
- `tools/marketing-kit/src/footage/place.ts`: `createNominatimGeocoder`, `readNominatimPlace`, `PlaceName`.
- `tools/marketing-kit/src/footage/recording.ts`: `FootagePosition`.

## Constraints
- Additive: nothing existing changes. Minor release 0.74.0.
- No network call in tests (fake fetch); time zones offline (no API key, no request per clip).

## Notes
- Research and frame skipped: the forward search mirrors the existing reverse geocoder; the time-zone lookup is a
  small CC0 library plus `Intl`.

## Decisions (auto)
- `@photostructure/tz-lookup` (CC0, maintained, offline, coarse near borders) over a time-zone API: no key, no rate.
- Offsets read from `Intl.DateTimeFormat` `longOffset`, so daylight saving follows the runtime's zone data.
- A search hit without a position, out of range, or without a name is dropped rather than failing the whole answer.
