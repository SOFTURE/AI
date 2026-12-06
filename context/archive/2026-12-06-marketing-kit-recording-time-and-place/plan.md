# Plan: marketing-kit-recording-time-and-place

## Approach
- `src/footage/recording.ts`: `readFootageRecording(json)` reads the format tags first, then the video stream's tags.
  Time: Apple's `com.apple.quicktime.creationdate` (local time with its offset, e.g. `2026-12-10T04:12:33+0700`), else
  `creation_time` (UTC). Position: `com.apple.quicktime.location.ISO6709`, else `location` / `location-eng` (Android),
  parsed by `parseIso6709` (degrees, DDMM and DDMMSS forms, optional altitude, CRS suffix). Device from the Apple or
  Android make and model tags. `readFootageProbe` sets `probe.recording`.
- `src/footage/place.ts`: `createPlaceLookup({ reverseGeocode, cache?, minIntervalMs = 1000, decimals = 3, now?,
  sleep? })` returns `lookupPlace(position)`: a cached answer (a found name or a known miss) without a call; calls
  for the same key in flight share one request; requests are serialized at least `minIntervalMs` apart. Failures are
  not cached. `createNominatimGeocoder({ userAgent, baseUrl?, language?, fetch?, zoom? })` and
  `readNominatimPlace(json)` turn Nominatim's `jsonv2` reverse answer into a `PlaceName` (label "locality, name").

## Key decisions
- An instant before 1990 is a camera with no clock set (QuickTime's 1904 epoch, 1970): unknown.
- `0,0` is no position (cameras write it when GPS is off).
- The shot time keeps the file's offset when it has one (`2026-12-10T04:12:33+07:00`); `creation_time` alone is UTC
  (`...Z`, `utcOffsetMinutes: null`), since most cameras write UTC there and some write local time mislabelled.
- The in-memory cache holds at most 1000 keys (oldest out first); an app passes its own cache to persist.

## Phases
### Phase 1: recording facts and place lookup (TDD)
- Tests first: `recording.test.ts` (iPhone, Android, camera and empty tags, odd values, 1904 epoch, 0,0, DDMM
  forms, offset forms, stream-tag fallback, `readFootageProbe` carries it, a real ffprobe run on ffmpeg-made fixtures
  with these tags: MOV with Apple tags, MP4 with `creation_time` and `location`, a file with none); `place.test.ts`
  (50 lookups at one spot make one call; distinct spots spaced by the interval; misses cached, failures not; the
  Nominatim reader on answers with city, town, village, only a country, an error and an odd shape; the geocoder
  sends the user agent and the language and refuses an empty user agent; HTTP errors and thrown fetches as values).
- Code: the two modules, exports in `src/index.ts`, CHANGELOG 0.52.0, version bump with the lockfile entry.
- Done when: the new tests pass, typecheck, lint, the marketing-kit suite and its dependents pass.

## Progress
- [x] Phase 1: recording facts and place lookup (`npx vitest run tools/marketing-kit/src/footage/recording.test.ts tools/marketing-kit/src/footage/place.test.ts`: 38 passed, the ffprobe fixtures under ffmpeg 6.1.1 included; coverage of the two modules 100 % lines, 96.9 % branches; marketing-kit suite passed; typecheck and ESLint clean)
