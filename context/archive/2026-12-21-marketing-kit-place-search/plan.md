# Plan: marketing-kit-place-search

## Approach
Mirror `createNominatimGeocoder` for `/search`; add `time-zone.ts` with `findTimeZone`, `getUtcOffsetMinutes`,
`readGmtOffset` and `getPositionUtcOffset`; export them from the index.

## Phase 1: place search and time zone (test-after)
- `place.ts`: `FoundPlace`, `SearchPlace`, `MAX_PLACE_SEARCH_RESULTS`, `readNominatimSearch`, `createNominatimSearch`.
- `time-zone.ts` and its tests; dependency `@photostructure/tz-lookup`; CHANGELOG 0.74.0; version bump.
- Done when: tests cover the URL, headers, limit clamping, empty query, every failure value, abort, default fetch,
  zones with half hours, west of UTC, daylight saving, unknown zone and invalid date; 100 % branches on both files.

## Progress
- [x] Phase 1: place search and time zone (38 tests in `place.test.ts` and `time-zone.test.ts`, 100 % branches)
