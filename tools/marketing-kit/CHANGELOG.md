# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/marketing-kit`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`marketing-kit@x.y.z`).

## 0.85.0

- **A draft keeps the work the next draft would repeat.** Drafting the same film again after a small edit (a caption,
  an overlay, one sentence) redid everything: every piece of the picture, every clip's sound and every jump cut's
  frames. Now what did not change is taken from the run before. Everything is keyed by content (the ffmpeg arguments
  and the SHA-256 of the files a step reads), never by a time or a date, and a kept result is the same bytes the step
  would write, so a draft's frames and sound are the same with and without it.
  - **Pieces of the picture** (`renderFootageDraft`, opt-in): with `keptPiecesDir`, a folder outside
    `<buildDir>/draft` that outlives the draft, a piece whose arguments and input files are those of a kept one is
    linked instead of drawn, a drawn piece is kept, and the entries a draft did not use are removed, so the folder
    holds one draft's pieces. `keptPiecesMaxBytes` caps what one draft keeps. A kept piece is taken only when its
    bytes still have the SHA-256 noted when it was drawn; a missing or damaged entry, a full disk or a folder that
    cannot be written mean the piece is drawn again, never a failed draft. `FootageDraft.piecesKept` and a log line
    say how many pieces were taken. Captions, the join and the sound are made every time, so a change of captions or
    of a window overlay redraws no piece.
  - **Clips' sound** (`transcribeFootage`, `prepareClipSounds`, always): the channel measure, the loudness measure and
    the extraction of each clip are noted in `<buildDir>/audio/<id>.kept.json`; a stage whose source bytes and
    arguments are the same starts no ffmpeg. A clip at a tempo is stretched once per sound and tempo
    (`applyClipTempos`).
  - **Jump cuts** (`chooseCutTransitions`, opt-in): with `keptFile`, a cut whose clip has the same bytes and whose two
    frames sit at the same seconds is answered without reading a frame.
  - **No clip is read only to learn that it did not change.** A clip `prepareFootage` took from or stored in the
    shared normalize cache carries `PreparedClip.contentKey`, the cache's key (the source's SHA-256 and every setting
    the clip was normalized with), noted next to the clip in the build folder. The pieces' keys use it instead of
    hashing the clip's bytes, and `createPreparedClipHasher(prepared)` gives the same to `chooseCutTransitions`
    (`hasher`). A clip without the key is hashed.
  - Measured on one core with a 94 s cut of 47 segments from 24 clips of 1080x1920: of a second draft's 148 s, the
    pieces took 62 s, the clips' sound 18 s and the cut frames 7 s; a second draft of an unchanged picture now starts
    none of those runs.
  - New: `keptPiecesDir`, `keptPiecesMaxBytes`, `FootageDraft.piecesKept`, `ChooseCutTransitionsOptions.keptFile` /
    `hasher` / `onMeasure`, `PreparedClip.contentKey`, `createPreparedClipHasher`, `onRun` on `prepareClipSounds`
    and `applyClipTempos`, and the helpers `createFileHasher`, `getKeptKey`, `getCommandKey`, `readKeptNote`,
    `writeKeptNote`, `tryWriteKeptNote`, `placeKeptFile`, `hasKeptFile`.
  - Migrate: nothing to change. To keep pieces, pass `keptPiecesDir` (and remove the folder with the film's build
    folder); to keep jump-cut measures, pass `keptFile` and
    `hasher: createPreparedClipHasher(prepared)`.

## 0.84.4

- **Finding the people on a photo takes about a third less processor time.** The detector's network
  (`findPhotoPeople`, `renderPhotoCover` with `findPeople: true`) walks its maps in fewer passes: four input channels
  per pass in the 1 × 1 convolutions, and the nine taps of a 3 × 3 convolution in one pass. Measured on one core, the
  whole network on a 416 × 416 input: 1,047 to 1,164 ms before and 695 to 719 ms after on a process's first photo, 964
  to 999 ms and 626 to 686 ms on the next ones. The additions keep their order and their float32 rounding, so every
  output value is the same bit for bit: the same people, boxes, scores and covers.
  - Migrate: nothing to change.

## 0.84.3

- **An estimate takes what the app already knows of a clip's file.** `estimateFootageFilm` (and
  `estimateSpeechRanges`) accept `knownFiles`: by clip id, the file's `duration` as `probeFile` read it and the
  `sha256` of its bytes. A clip with a length is not probed and a talking clip with a hash is not read, so a film of
  24 stored clips starts no ffprobe process and reads no clip (before: 24 processes and 24 whole-file reads; on a
  loaded two-processor server that was 13 to 26 s). The estimate's numbers are the same. A fact that cannot be a
  length or a SHA-256 is ignored and the clip is probed or hashed as before; a missing file still fails.
  New: `KnownClipFile`, `getClipCacheKeyFromHash` (the clip key `getClipCacheKey` builds, from a stored hash).
  - Migrate: nothing to change.

## 0.84.2

- **A clip's sound at a tempo keeps the voice's timbre.** A clip played faster or slower (`FootageClip.tempo`,
  `stretchAudio` in `normalizeFootage`, `applyClipTempos` and the isolation ranges) is now stretched with `atempo`
  (`CLIP_TEMPO_STRETCH`) instead of `rubberband`. Measured on recorded stereo voices at 1.1 and 1.25, `rubberband`
  (each channel stretched apart, `formant=preserved` a no-op at pitch 1) moved the long-term spectrum of the heard mix
  by 1.5 to 2.3 dB (peaks 5 to 7.6 dB), lowered the second formant by 4 to 9 % and the HNR by 1 to 3 dB: the voice
  sounded different from the same voice at 1. `atempo` stays within 0.4 dB and 1 % of the source.
- `rubberband` (still used for music and sound effects, `findTempoStretch`) now stretches the channels together
  (`channels=together`), which keeps a stereo sound's channels in phase.
  - Migrate: nothing to change. A normalized clip at a tempo other than 1 has a new cache key (it carries the stretch),
  so it is normalized again once.

## 0.84.1

- Dependencies (#2131): `hyperframes` 0.10.70 (still pinned).

## 0.84.0

- **Photo covers fit the profile grid.** Instagram (since January 2025) and TikTok show the centre 3:4 of a vertical
  cover in the profile grid (rows 240 to 1680 of 1080×1920). `renderPhotoCover` now fills that window with the photo
  (`fit: "grid"`, the default): an upright 3:4 phone photo shows whole on the grid, the `focus` point stays inside the
  window, and the frame's bare top and bottom continue the photo's edge, stretched and blurred. Before, the photo
  filled the whole 9:16 frame and the grid cut its top and bottom eighth (a subject at the photo's foot disappeared).
  New: `fit` (`PHOTO_COVER_FITS`), `getCoverGridWindow`, `COVER_GRID_ASPECT`, `getGridCoverCrop`.
- **Low text starts on one row.** `textPosition: "lower"` (the default of `title-bottom`, `kicker-title`, `pill`) puts
  the block's head on a fixed row (1180 of 1920) instead of its foot, so the kickers and titles of a profile's covers
  line up whatever the number of title lines; a block too tall for that row (three lines and more) moves up to end
  where low text ended before.
  - Migrate: covers drawn with the defaults change. `fit: "frame"` keeps the old crop; there is no switch back to a
  foot-anchored low block.

## 0.83.3

- **A light `/og/info` entry for a server that only reads.** `@softure-ai/marketing-kit/og/info` exports what reads
  without drawing: `readPhotoInfo` and the photo's orientation and crop, `readFontFileInfo` and
  `findMissingCharacters`, `loadOgFonts` and the glyph checks, the photo cover's limits and geometry
  (`PHOTO_COVER_*`, `MAX_COVER_*`, `COVER_SAFE_*`, `getCoverBand`, `getCoverTextArea`, `getCoverCaptionSize`,
  `isPointUnderCoverText`) and the cover's types. It loads neither `satori` (3.7 MB of source a bundled server keeps
  once per bundle) nor `@resvg/resvg-js`. `/og` still exports every name, with the same values. The README's bundling
  note lists `satori` next to `@resvg/resvg-js` in `serverExternalPackages` for a server that draws.

## 0.83.2

- **`renderPhotoCover` frees its memory and takes half the time** (issue #2099). Each drawing runs on a libuv thread
  and frees its parsed SVG, the photo's bytes and its pixels when it is done, where a cover kept about 125 MB of native
  memory until the next garbage collection (eight 1080×1920 covers in one process: about 1100 MB grown before, flat
  now). The text is drawn in the rows around it instead of the whole frame, each layout once per cover, the four
  `textPosition: "auto"` positions at the same time, and the photo's quarter-size sample once for the positions and
  `tone: "auto"`: a kicker-title cover with both `auto` plus its 540×960 preview from a 12 MP photo, 2.0 s before,
  1.1 s now (4 CPUs). Every cover keeps its bytes (513 covers compared: every layout, position, tone, offset and the
  accent at three sizes and three photos).
- New `encodeJpeg` option: the app's JPEG encoder (for example `sharp`) in place of `jpeg-js`; README, "Photo cover".
  - Migrate: nothing. An app that collected after every cover, or drew covers in a child process to free memory, can
  stop.

## 0.83.1

- `downloadClip` no longer leaves a `.part` file behind when it refuses a body over its byte cap or the download
  fails mid-stream: it now waits for the file stream to close before cleaning up (the file could be created after
  the cleanup on a busy machine).
  - Migrate: nothing.

## 0.83.0

- **A file's sound gets a fingerprint that survives its container.** `fingerprintAudio(file, { audioStream, signal })`
  decodes one audio stream to 16-bit mono PCM at 16 kHz and answers the SHA-256 of the samples as
  `pcm16k1-sha256:<hex>` (`AUDIO_FINGERPRINT_RECIPE`) with the decoded seconds, streaming without keeping the samples.
  The same audio copied into another container (an m4a wrapped in a video with `-c:a copy`, a remux) gets the same
  fingerprint, so an app can reuse what it bought for that sound; a re-encode gets another one. A file without that
  audio stream answers `no-audio-stream`, an unreadable one `unreadable`; an abort rejects. `buildAudioFingerprintArgs`
  builds the ffmpeg arguments. Nothing else changes.

## 0.82.0

- **A loudness pass measures several spans as one sound, on any audio stream.** `measureSoundLoudness` takes
  `spans` (stretches joined end to end in one `ebur128` pass, gated as one sound: a clip's speech without the room
  between its words; an empty list answers null without running ffmpeg) and `audioStream` (the index among the file's
  audio streams, `FootageProbe.audioStream`, so a clip whose first stream ffmpeg cannot decode is measured on the one it
  can). `buildSoundLoudnessArgs(file, span | spans, { audioStream })` builds the same pass; a span that ends before it
  starts, starts before 0 or is not a number is refused naming it, and `span` with `spans` is refused naming the step.
  New exported types `SoundSpan`, `SoundLoudnessOptions`, `SoundLoudnessArgsOptions`. Calls without the new options
  run exactly as in 0.81.0.

## 0.81.0

- **Every sentence can start a new caption card.** A footage film's `captionBreakOnSentence: true` keeps the words of two
  sentences off one card in every caption style, in the render and the draft alike: a card ends after a word ending in
  `.`, `?`, `!` or `…` (a closing quote or bracket after it allowed) and wherever the words' new optional `sentence` id
  changes, so a sentence the cut kept without its full stop no longer runs into the next clip's sentence; evening out
  (`captionMinWords`) never joins or moves words across a sentence either. A sentence's lone last word still joins the
  card before it when the join fits (`captionMaxWords` + 1, `captionMaxCharacters`), otherwise words move over inside
  the sentence. `TimedWord` takes `sentence?: string`, which `remapWords` keeps; `captionChunks`, `phraseChunks` and
  `balanceCaptionGroups` take `breakOnSentence`. New exports `isSentenceBreak`, `isCaptionGroupBreak`. Without the
  key, cards stay as in 0.80.0.

## 0.80.0

- **The photo cover's text block takes a precise height, inside the networks' safe zones.** `renderPhotoCover` takes
  `textOffsetPercent` (0 to 100) for `title-bottom`, `kicker-title` and `pill`, instead of `textPosition` (`auto` included): the drawn
  block sits that far down the text area, the centre 4:5 band without the top bar and the foot the Reels, TikTok and
  Shorts apps draw over (rows 288 to 1248 of a 1080×1920 cover), 0 at its top, 100 at its foot, a soft stripe of
  scrim around it. A block taller than the area is refused naming its rows; with `textPosition` too, or on another
  layout, it is refused. The result answers `textOffsetPercent` (null otherwise). New exports `getCoverTextArea`,
  `COVER_SAFE_TOP` (0.15), `COVER_SAFE_BOTTOM` (0.35). Covers without it draw byte for byte as before.

## 0.79.0

- **The photo cover finds the people on the photo and keeps its text off them.** `renderPhotoCover` takes
  `findPeople: true`: a local detector (YOLOX-Nano, Apache 2.0, run in TypeScript from `models/`, about a second of
  CPU, no network; new export `findPhotoPeople`) finds the people, and the result's new `people` answers each person
  the crop shows as a box on the cover, whom the drawn text covers (`covered`), every text position with whom it would
  cover and how busy the photo is under it (`positions`), and the position that covers no one over the quietest part
  of the photo (`clearPosition`). `textPosition: "auto"` (new export `PHOTO_COVER_TEXT_POSITION_OPTIONS`) draws there
  (or, when every position covers someone, where the fewest pixels of people are covered) and answers the position it
  chose. `people` takes an earlier finding back so the same photo is not searched twice; `peopleModelsDir` names the
  detector's folder for a bundled app. Without these options a cover draws byte for byte as before and answers
  `people: null`. New exports `PhotoCoverTextPositionOption`, `CoverPeople`, `PhotoPeople`, `PEOPLE_MODEL`.

## 0.78.0

- **The photo cover's text block goes high, in the middle or low.** `renderPhotoCover` takes `textPosition`
  (`PHOTO_COVER_TEXT_POSITIONS`: `top`, `upper`, `middle`, `lower`) for `title-bottom`, `kicker-title` and `pill`, so
  the kicker and title can stand over empty sky or background instead of the people, the photo's crop unchanged. `top`
  puts the block's head 48 px under the centre 4:5 band's top (about 17 % of a 1080×1920 cover) and keeps it to the
  band's upper half, the scrim falling from the top; `upper` puts its head 15 % of the band lower (about 25 %) within
  the upper two thirds, a soft stripe of scrim around it; `middle` centres it in the middle third; `lower` is the
  default, today's place, drawn byte for byte as before. Text that does not fit its position's part of the band is
  refused, naming it. The other layouts have their own place and refuse a position. The result answers
  `textPosition` (null for the layouts that take none). New exports `PHOTO_COVER_TEXT_POSITIONS`,
  `PhotoCoverTextPosition`.
- **The photo cover's text picks its tone from the photo under it.** `tone: "auto"` (new export `PHOTO_COVER_TONES`)
  reads the median brightness of the cropped photo under the text block and draws dark text over a light scrim when
  the light colour reads under `COVER_LIGHT_TONE_MIN_CONTRAST` (2.2:1, the footage's bare-text bound) against it, as
  over a white sky, else today's light text over a dark scrim. The result carries `tone` (the tone drawn) and
  `backdropContrast` (the measured ratio; null unless `auto` measured). `light` stays the default; `light` and `dark`
  draw byte for byte as before. New exports `PhotoCoverToneOption`, `COVER_LIGHT_TONE_MIN_CONTRAST`.

## 0.77.5

- **The music and the sound effects are read only as listed audio containers when the film is rendered.**
  `buildMusicArgs` (the music track of `renderFootage` and the draft), `buildFilmMixArgs` (the music and every sound
  effect file) and the draft's music input now carry `getInputGuardArgs(AUDIO_CONTAINERS)` before their `-i`, so a
  music or effect file that was not checked by `prepareFootage` is refused there too. README: the lower-level
  helpers take files already accepted by `probeFile` or `probeAudio`.

## 0.77.4

- **Local media files are read only as listed containers.** ffmpeg picks a demuxer by a file's content, and some
  demuxers read other files or URLs the content names. `probeFile` (a local clip, so `prepareFootage` and the
  estimates) now opens a file with only the `file` protocol and `VIDEO_CONTAINERS` (`mov`, `matroska`); `probeAudio`
  (a film's `music.file`), `inspectRecordingFile` and `measureAudioQuality` with `AUDIO_CONTAINERS` (`mp3`, `aac`,
  `wav`, `ogg`, `flac`, `caf`, `mov`, `matroska`). Another container is refused before anything it names is opened:
  `<path>: not an MP4, MOV, Matroska or WebM video`, or `<path>: not an MP3, AAC, WAV, Ogg, FLAC, CAF, MP4, MOV,
  Matroska or WebM audio file` (`unreadable` for the audio checks, so a picture handed in as a recording is now
  `unreadable`, not `has_picture`). `runFfprobe` always opens through the `file` protocol and takes `formats`;
  `getInputGuardArgs(formats)` gives the same input options to an app's own ffmpeg call.

## 0.77.3

- **The estimate reads only local clip files.** `estimateFootageFilm` and `estimateSpeechRanges` probe a clip's own
  file or a URL clip's checked copy in `<buildDir>/sources` (the one `prepareFootage` downloads and checks), and never
  a URL. A URL clip with no copy yet fails the estimate with `clip "<id>": not downloaded yet; prepareFootage
  downloads and checks it before an estimate.` An app that estimates a film with URL clips runs `prepareFootage`
  first.

## 0.77.2

- **A downloaded clip is read only as an MP4, MOV, Matroska or WebM video.** ffmpeg picks a demuxer by a file's
  content, not only its name. Right after the download, `prepareFootage` now checks the copy (`checkDownloadedClip`):
  ffprobe opens it with only the `file` protocol and the `mov` and `matroska` demuxers (`DOWNLOAD_DEMUXERS`), and
  anything else is an `input` failure ("the download is not an MP4, MOV, Matroska or WebM video"). ffmpeg then copies
  its first video stream and its audio streams unchanged into a file its own muxer writes (MOV keeps rotation and the
  recording tags, the creation time included); every later step reads that file. The checked copy is named
  `<hash>-checked<ext>`, so a copy an earlier version downloaded is downloaded and checked again once.
- **A redirect from `https:` to `http:` is refused** (`downloadClip`), as an `input` failure.
- The `fetch` run option says that a `fetch` of the app's own gets only the check before each request.

## 0.77.1

- **A downloaded clip is saved with a video extension.** `getDownloadPath` keeps the URL's extension only when it is
  one of `DOWNLOAD_EXTENSIONS` (`.mp4`, `.mov`, `.m4v`, `.webm`, `.mkv`), else the copy is saved as `.mp4`, so ffmpeg
  never opens a downloaded file as a playlist or another format it picks by extension. A copy downloaded earlier
  under another extension is downloaded again once. The README says that a clip's local `source` path must come from
  a trusted source.

## 0.77.0

- **Text over a bright picture turns dark by itself.** Text drawn straight on the picture (a highlight `hook_title`'s
  place row, an `end_word` without its own text colour, `phrase` captions) was always white with a dark shadow, and
  white on a white sky was lost. The draft and the render now read the picture under each such text while it shows
  (three small grey crops of its clip) and draw it in dark ink (`#111111`, a soft light shadow) where white's
  contrast against the median of that picture is below 2.2:1. A film over a dark or mid picture is drawn exactly as
  before. New: `ResolvedOverlay` `placeInk` (hook title) and `ink` (end word), `FootageComposeInput.captionInks`,
  `FootageDraftCaptionsInput.captionInks`, and the helpers `chooseTextInk`, `getBareTextAreas`, `getTextInkSamples`,
  `measureTextInks`, `findFilmTextInks`, `createGreyCropReader`, `buildGreyCropArgs`, `DARK_INK`, `DARK_INK_CSS`,
  `LIGHT_INK_MIN_CONTRAST`. Each text that turned dark is logged (`text ink: ...`).

## 0.76.2

- **The clip download checks the address it connects to.** Without a `fetch` of the app's own, `downloadClip` (and
  so `prepareFootage`) sends each hop through `node:http`/`node:https` with a socket lookup that resolves the host and
  refuses it unless every address is public, the same `input` failure as the check before the request; no pooled
  socket is reused. Before, the check resolved the host and the global `fetch` resolved it again to connect. New
  export `createPinnedFetch`. An app that passes its own `fetch` keeps it, with the check before each request only.

## 0.76.1

- **Clip URLs are downloaded only from public hosts, with a time limit and a size cap.** `prepareFootage` (and every
  entry point that prepares clips) now checks each hop of a URL clip before it requests it: `http:` or `https:`
  without credentials, and every address of its host public (`isPublicAddress`: no loopback, private, link-local,
  carrier-grade NAT, unique-local or other special-purpose range). Redirects are followed by the kit, at most 5; the
  transport (`fetch`) is asked never to follow them. The whole download ends after `downloadTimeoutMs` (10 minutes by
  default), and the body streams to the `.part` file up to `maxDownloadBytes` (2 GiB by default) instead of being held
  in memory. A refused URL, too many redirects or a file over the cap is an `input` failure; a time-out a `process` one.
  New run options `resolveHost`, `downloadTimeoutMs`, `maxDownloadBytes`; new exports `downloadClip`,
  `isPublicAddress`. A clip on a private host is refused now: give a local file path instead.
- **A film's and a clip's id are checked in the library path too.** `prepareFootage` refuses an id that is not
  lowercase letters, digits and hyphens (the rule `marketing.json` already applies), as an `input` failure.

## 0.76.0

- **A gate in a segment's level: the hits stay, the room between them goes quiet.** `EdlSegment.level.gate
  { reductionDb, thresholdDb? }` lowers a segment's sound between its loud moments (a crowd's jumps, claps, landings)
  by `reductionDb` (3 to 40 dB, 15 by default) and leaves the hits as they are. It is a soft downward expander on the
  peaks (ratio 4) that opens in 3 ms and closes over 300 ms, so the room fades down after a hit and back up for the
  next one instead of cutting to silence. It acts first, on the sound as recorded, then the gain, the limiter and a
  match. Without `thresholdDb`, `resolveSegmentLevels` reads it from the segment as the speech track plays it: the
  floor is the median of its 20 ms window peaks, the threshold sits halfway in dB from it up to the loudest window,
  and the gate is left off when nothing rises 9 dB over the floor. It now also answers `gates` (what each gate did,
  the floor before and after), which the draft and the render log (`describeLevelGate`); a match is measured through
  the gate. `buildSpeechArgs` refuses a gate whose threshold was not resolved. `diffEdl` names it. Helpers:
  `findGateThreshold`, `measureSoundWindows`, `readSoundWindows`, `buildSoundWindowsArgs`.

## 0.75.0

- **A segment's own sound level.** `EdlSegment.level` sets a gain in dB on everything the segment plays (`gainDb`,
  -40 to +20; a volume of 0.3 is about -10.5 dB), applied after its layers are mixed and before the speech track's
  loudness pass, so the balance it sets survives the pass's one gain. `peakCeilingDb` (-24 to -0.5 dBTP) adds a true
  peak limiter at 4x the film's rate after the gain: claps, jumps and landings are tamed without touching the rest.
  `match: { clip, start, end }` brings the segment's loudest short-term (3 s, EBU R128) loudness to that of a
  reference span, such as a sound reel's music, its peaks held at `peakCeilingDb` (-3 dBTP by default):
  `resolveSegmentLevels` measures both and turns the match into a plain gain before the speech track is cut, and the
  draft and the render log what it did (`describeLevelMatch`). `buildSpeechArgs` refuses a match that was not
  resolved. `diffEdl` names a level change; `validateEdl` checks a match's clip and span. Measuring helpers:
  `measureSoundLoudness`, `readSoundLoudness`, `buildSoundLoudnessArgs`.

## 0.74.1

- Dependencies (#1869): `satori` 0.67.1 (still pinned).

## 0.74.0

- **A place found by its name, and the local time of a position.** `createNominatimSearch` asks Nominatim's `/search`
  for the places a name stands for ("Ha Long Bay"), best match first, with their position (`FoundPlace`: a `PlaceName`
  plus latitude and longitude; `limit` 1 to `MAX_PLACE_SEARCH_RESULTS`, 5 by default). Like the reverse geocoder it
  answers failures as values and rethrows only an abort. `findTimeZone` names the IANA zone at a position (offline,
  `@photostructure/tz-lookup`, CC0), `getUtcOffsetMinutes` gives a zone's offset at an instant with daylight saving,
  and `getPositionUtcOffset` joins the two, so an app can give footage that kept only UTC (a transcode) its local time
  once it knows where it was filmed.

## 0.73.1

- Dependencies (#1865): `hyperframes` 0.10.46, `satori` 0.67.0 (still pinned), `playwright` ^1.66.1, `tsx` ^4.23.16.

## 0.73.0

- **A drop entrance goes down to one letter a second.** `style.typing_speed` on a dropped text (hook title, keyword,
  end word) now takes 1 to 40 letters a second (`MIN_OVERLAY_DROP_SPEED`), so a short title can drop in across the
  whole stretch it stays on (seven letters at about 2.2 a second over 3.8 s). `fitDropSpeed` still raises a pace whose
  last letter would not land 0.5 s before the end. A typed entrance, a search bar and a note strip keep 4 to 40
  characters a second; below 4 they are refused with a message naming both floors (it used to be zod's ">=4").

## 0.72.0

- **A drop entrance takes its own pace.** `style.typing_speed` (4 to 40) is now read on a dropped text too (a hook
  title, a keyword or an end word with the `drop` entrance, or an end word without another entrance): its letters a
  second, so a lower value drops them one after another more slowly (one every `1 / speed` s,
  `getDropLetterGap`), each letter falling a little softer at a slow pace (`getDropFallSeconds`: two gaps, 0.3 to
  0.5 s). The pace is raised just enough that the last letter lands `DROP_READ_SECONDS` (0.5 s) before the overlay
  ends (`fitDropSpeed`), so a short overlay never cuts its last letters off; the resolved overlay carries it as
  `dropSpeed`. The render (GSAP stagger and fall) and the draft (each letter's fade-in time) follow the same pace.
  Without `typing_speed` a drop keeps its own pace (one letter every 0.067 s, a 0.3 s fall). `readEdl` used to refuse
  `typing_speed` on a drop entrance ("only a typed entrance, a search bar or a note strip has a typing speed"); new
  helpers: `isDroppedOverlay`, `getDropSeconds`.

## 0.71.3

- **The draft shows the render's colours under ffmpeg 7.1.** The render's picture is tagged BT.709, and ffmpeg 7's
  filter graph converts every source without colour tags (and every RGB card, overlay or colour canvas) into that
  matrix; the draft carried no tags and kept the BT.601 values, so under ffmpeg 7.1 its colours, and the grey every
  draft-vs-picture check compares, differed from the render's on every frame (it read as panels about 2 px off; the
  geometry was the same). The draft, its pieces and the joined draft are now tagged BT.709 as the picture is
  (`-color_primaries bt709 -color_trc bt709 -colorspace bt709`). Under ffmpeg 6 only the tags change.

## 0.71.2

- **A held panel stays still under ffmpeg 7.1 and at any clip rate.** A panel's `hold` (0.69.0) cloned its first frame
  with `tpad` right after `setpts`, which under ffmpeg 7.1 leaves the frame rate unknown: every clone got the first
  frame's time and the panel played its shot from the start instead of holding it. A clip at another rate than the
  film's (60 fps) held for the wrong time. The hold chain sets the film's rate before `tpad`
  (`setpts=PTS-STARTPTS,fps=30,tpad=…`), so the still lasts exactly its hold in the draft and the render.

## 0.71.1

- **A stretched clip's sound ends with its picture.** On an AAC source (every phone clip) `rubberband` dropped up to
  ~50 ms of the stretched sound's tail, so a clip at 1.2 had its sound end before its picture. The normalize step pads
  the stretched sound (`apad`) and cuts it to the played length with the picture. A clip without a tempo is untouched.
## 0.71.0

- **Sound effects and music take a tempo.** A segment's or an overlay's `sfx` and the film's music take `tempo` (0.5
  to 2, absent 1) and `pitch` (`keep`, the default: stretched with the pitch and formants kept; `follow`: the speed and
  the pitch change together, `asetrate`). A stretched sound effect lasts its file's length divided by the tempo on
  the film's timeline (`planSoundEffects`, the cue's `tempo`/`pitch`), and the film's mix stretches it before trimming
  it (`buildFilmMixArgs`, `stretch`); the music track is stretched before it is looped, ducked and faded
  (`buildMusicArgs` `tempo`, `stretch`), in the render and the draft, so bought music stays cached as bought.
  `getSoundTempoFilter`, `getSoundTempo`, `findSoundStretch`, `SOUND_PITCHES`, `stretchAudio`'s `pitch`;
  `marketing.json` takes `footage[].music.tempo` and `pitch`. A sound without a tempo, or at 1, plays exactly as before.

## 0.70.0

- **Clip tempo.** A footage clip takes `tempo` (0.5 to 2, absent 1): it plays faster or slower with its pitch kept.
  The normalize step stretches its picture (`setpts`, 30 fps kept) and its sound (`rubberband` with formants kept,
  `atempo` where ffmpeg lacks it, `findTempoStretch`); the prepared clip's `duration` is the trimmed one divided by the
  tempo, and the tempo is in the normalize stamp and the shared cache key. `transcribeFootage` keeps buying and
  caching in source seconds (`getSourceSeconds`), then answers the words scaled and the speech stretched
  (`applyClipTempos`), so the cut, captions, overlays, declick and the mix follow the played seconds unchanged;
  `isolateSpeechRanges` keys a tempo clip's ranges apart. `stretchAudio` stretches any sound file, and
  `scaleTimedWords`, `scaleTimeRange` and `toPlayedSeconds` scale times. `marketing.json` takes `footage[].clips[].tempo`.
  A clip without a tempo, or at 1, normalizes, caches and renders exactly as before.

## 0.69.0

- **A panel held on a still, and the panel left growing into the full frame.** A panel's `hold` (seconds into the
  segment) shows its first frame (its shot at `start`) as a still until then, after which it plays from `start`, in
  still and moving panels alike (`getHoldFrames`); `validateEdl` asks its clip only for what plays after the still
  and refuses a hold past the segment. An exit's `others: "grow"` grows the one panel left into the full frame over
  the exit's frames (any exit kind; with `cut` it still takes its frames): its whole shot scaled from its window's
  crop to the frame's, its window opening to the frame, eased like a step, then the full frame, so the next segment on
  a cut continues from it (`PanelPose.cover`, `PanelCover`). Without the fields nothing changes.

## 0.68.0

- **Overlays across the shots of a voiceover.** A footage film's `overlayVoiceSentences` (the sentences of a voice
  laid under changing pictures, in film seconds from each sentence's first word to its last) lets a text overlay
  (`VOICE_SPANNING_KINDS`: keyword, lower third, list, search bar, place card, counter, date stamp, note) run on
  across the cuts between shots that fall inside one sentence, as long as every cut it crosses lies in the same
  sentence; a cut between sentences, moved captions, panels or a split screen still stop it, and the reason says so
  (`..., between sentences of the voice`). A punch-in, a shrink, an arrow, a highlight, a sticker and an object box
  stay inside one shot. Over a voice cut every 2 s, a three-point list on the voice's words can now stand under its
  sentence. `findVoiceCutSentence(edl, index, sentences)` names the sentence a cut falls inside and
  `findOverlayRoomEnd(edl, { start, kind, sentences })` how far an overlay may run from its start. Without the field
  nothing changes.

## 0.67.0

- **Light study copies.** `prepareFootage(film, { ..., frame })` normalizes the clips to the given frame instead of
  the format's (`PrepareFootageOptions`); `getStudyFrame(film, width?)` gives the format's frame scaled to
  `STUDY_FRAME_WIDTH` (540) with even sides. The frame is in the stamp and the shared cache's key, so a study copy and
  a full copy of one clip live side by side and never stand in for each other. An app can study every clip it is given
  (contact sheets, motion, transcripts) on small copies and normalize at full size only the clips a cut uses. A frame
  with odd, zero or fractional sides is refused as an input error before anything is normalized.

## 0.66.0

- **Who is speaking?** `findVoices(file, { segments, workDir, audioStream? })` counts the voices in a clip's speech
  and gives each a speaker embedding, locally, with no network, paid call or native module: CAM++ (3D-Speaker,
  Apache 2.0, credited in NOTICE) runs in TypeScript from the float16 weights shipped in `models/`. `matchVoice`
  compares a voice with known voices and answers `same`, `other` or `unsure` (never a guess in between).
  `embedSpeaker`, `computeFbank`, `groupVoices`, `cutSpeechWindows`, `averageEmbeddings`, `compareSpeakers` and
  `SPEAKER_RULES` expose the steps. Its embeddings match the ONNX model's; tests on generated, CC0 sound.

## 0.65.0

- **Is anyone speaking?** `detectSpeechActivity(file, { workDir, audioStream? })` measures a clip's speech locally,
  with no network, paid call or native module: Silero VAD 6.3's 16 kHz network runs in TypeScript from the weights
  shipped in `models/` (MIT, credited in NOTICE), and gives `hasSpeech` (at least one second of speech), the speech
  seconds and ratio, the segments and the model's name. `measureSpeechSamples`, `getSpeechProbabilities`,
  `findSpeechSegments` and `SPEECH_ACTIVITY_RULES` expose the steps. Its probabilities match Silero's ONNX model; wind,
  engine noise and near silence give no speech, spoken sentences do (tests on generated, CC0 sound).

## 0.64.0

- **A sound under a segment.** An EDL segment may lay a second sound under its own at its own level
  (`bed: { clip, start, end, volume }`, type `EdlBed`): for example a sound reel's music ducked under a line spoken
  by the picture's clip, which keeps its own words and captions. `buildSpeechArgs` mixes it in both cut modes, so the
  draft and the render agree; `validateEdl` checks its clip, end and length like `audio`; `diffEdl` names it. A bed
  adds no words to the film. EDLs without it are unchanged.

## 0.63.3

- **Clips whose first audio stream has no decoder.** A clip whose first audio stream ffmpeg cannot decode (a newer
  phone's spatial audio track, which ffprobe lists without a codec name) no longer fails the normalize step with "no
  decoder found": `readFootageProbe` picks the first decodable audio stream (`FootageProbe.audioStream`, its position
  among the audio streams; `getAudioMap` gives the `-map`), and normalize and the clip sound read that one. A clip
  with no decodable audio stream counts as a clip without sound (`hasAudio: false`, silence). No change for clips
  whose first audio stream decodes; a hand-built probe without `audioStream` still means the first stream.

## 0.63.2

- Dependencies (#1774): `hyperframes` 0.10.33, `playwright` ^1.66.0.

## 0.63.1

- **Frames past the end of the picture.** `extractFrames` no longer throws when a frame time lands past the video
  stream's last picture (a short phone clip whose sound runs longer than its picture, so the container's duration
  overshoots): that frame is taken at 0 s instead, once per sheet, and later ones are left out. A frame ffmpeg exits 0
  on without writing (ffmpeg 6) counts as failed too. A frame that still cannot be written is an `{ ok: false, error }`
  naming the file; only an abort rejects. No change for clips whose frames were written before.

## 0.63.0

- **Overlays on a panel, and one line across the room.** An overlay's `panel` (keyword, lower third, list, place card,
  counter, note) is placed inside that panel's rectangle of the panels segment it starts in, its position, side and
  centre read there, its type sized by the film's frame; refused when the panel is hidden, moves or leaves while it
  shows, or the overlay leaves the segment (`findOverlayPanelBox`). `style.fit: "width"` sets a keyword's or a place
  card's text on one line across its room (the panel's, else the safe zone's), the type size from the text
  (`getFittedFontSize`). Off unless set: every other overlay is placed exactly as before.

## 0.62.0

- **Panels that move.** A panels span takes timed `steps` (to a named `layout` or to `boxes`, 3 to 12 frames each,
  default 5, easing `linear_out` or `ease_in_out`, never past the target), each panel following by `move` or `reveal`
  (picture pinned, window growing from an `edge`), and an `exit` of one panel (`cut`, `slide`, `shrink`) while the
  others `stay`, settle to the `center` or cut to the `full` frame. Extra panels beyond the first layout start hidden,
  so a run of small uneven steps is a stepped reveal. Drawn by one builder for the draft and the render's picture
  (`buildPanelsPicture`, `getPanelsMotion`), locked on every frame of every step in `footage/panel-motion.test.ts`;
  `validateEdl` checks order, length, hidden panels and windows. `radius` and `border` are refused with motion for now.
  Without `steps` or `exit` every EDL draws exactly as before.

## 0.61.0

- **Panels: several clips in one frame.** A segment's `panels` plays one to three clips at once, each in its own
  rectangle on a canvas, through named layouts `single`, `stack`, `side_by_side`, `pip` and `split` (the split
  screen's bands, now one layout of the panels; `split` itself is unchanged) or a panel's own `box`. Each clip covers
  its rectangle, cropped at a `focus` point; the canvas is a colour (black by default) or a blurred copy of a panel;
  `gap`, `radius` and `border` are off by default. The segment's sound stays its own. The draft and the render draw the
  same picture with one filter builder (`buildPanelsFilters`), locked frame by frame for every layout in
  `footage/panels.test.ts`. `validateEdl` checks the layout's panel count, the clips' spans and boxes, and the same
  stillness and neighbour rules as a split; `estimateFootageDraftMemory` counts a decoder per panel. Without `panels`
  every EDL draws as before.

## 0.60.0

- **Every overlay can be placed on a point of the frame.** `style.center: { x, y }`, in px of the film's frame, centres
  an overlay's card on that point in place of its kind's own place (`position`): a keyword, a lower third, a list, a
  hook title, a search bar, a place card, a counter, a date stamp, a note, an end word, a progress mark, and a shrink's
  window. The card keeps its size and look and is kept inside the platform safe zone (a shrink's window inside the
  frame, on even px); a card that would land on the caption rows is refused unless the overlay has `captions_yield`.
  The render and the draft move every part of it by the same step (`moveOverlayTo`, exported, with
  `OVERLAY_CENTERED_KINDS`). A punch-in, an arrow, a highlight, a sticker and an object box refuse it (they zoom the
  picture or sit on their `anchor`), and `center` with `position` is refused. Without `center` every overlay sits
  where it did.

## 0.59.0

- **A lower third without a side sits on the frame's axis.** A `lower_third` with no `style.side` used to hug the safe
  zone's left edge (in a 1080 px reels frame 84 px from the left), so a place label stood visibly left of the captions
  under it. Its card now centres on the frame's vertical axis in the centred span (`getCentredSpan`), as a stacked list,
  a note, a checklist and the captions do; its dot and its text keep their order on the card's left, and a wrapped one
  fills the span. The resolved lower third carries `isCentred: true`, and the render's clip gets the `center` class.
  `side: "left"` and `"right"` are unchanged: an app that wants the old place passes `side: "left"`. The draft and the
  render move together (`getSideTextLayout`, `getDrawnOverlayCard`), locked by `tests/draft-cards-match-render.test.ts`.

## 0.58.1

- **A word timed through a silence keeps its place when the cut ends in that silence.** `remapWords` places each word
  by its sayable part (`toSayableWord`): a cut right after the word is said keeps the word, and its caption, ending
  where it can be said. Before, its middle lay in the silence the cut removed and the word was dropped. Words said at
  a normal pace are placed as before. `toSayableWord` and its constants now live in `footage/words.ts`; the exports
  are unchanged.

## 0.58.0

- **No caption card flashes up as an overlay it gave way to leaves.** A card that an overlay with `captions_yield`
  covers all of but less than `CAPTION_YIELD_MIN_SECONDS` (0.6 s) is not drawn at all, in the render and the draft
  alike; `isCaptionLostToYield` tells such a card, so an app describing the draft's frames can leave it out too. A
  card no such overlay touches is drawn as before.
- **A word timed through a silence no longer holds its card there.** `getFootageCaptionChunks` times each word as
  `toSayableWord` does: a word the transcript holds longer than `CAPTION_SECONDS_PER_LETTER` (0.15 s) a letter, and
  never less than `CAPTION_WORD_MIN_CAP_SECONDS` (1 s), ends there for the captions. Its card then ends 0.35 s later,
  and a silence after it ends the card (`CAPTION_BREAK_SECONDS`). Words keep their text and starts.

## 0.57.0

- **Captions never stay on screen through a silence.** A silence longer than `CAPTION_BREAK_SECONDS` (1 s) between two
  words always ends a caption card, in every caption style: `captionChunks` (`highlight`, `ribbon`) now breaks there,
  `phraseChunks` breaks there even after a word that keeps with the next, and `balanceCaptionGroups` (`minWords`)
  never joins or moves words across it. A film with a stretch without speech between two spoken parts shows no card
  in that stretch; with `getCaptionSpans` a card ends at most 0.35 s after its last word. `isCaptionBreak` tells a
  silence from a pause. Continuous speech is cut as before.

## 0.56.0

- **A sound's map.** `mapSoundFile` decodes a span of an audio or video file's sound once (mono float PCM at
  `SOUND_MAP_SAMPLE_RATE`) and `mapSoundSamples` reads what a film cut to that sound can cut on, in the span's time:
  the tempo (60 to 190 BPM, leaning towards 120 against doubled or halved readings) with a `confidence`, the beats
  tracked onto the sound's real onsets (each attack placed within a millisecond or two, so a click track's beats land
  within one frame) with every fourth one from the loudest phase marked a downbeat, the drop (the largest rise of
  loudness over two seconds, `DROP_MIN_RISE_DB`, placed on its strongest onset), the sections (`silence`, `quiet`,
  `build`, `drop`, `steady`, split where the loudness changes by `SECTION_CHANGE_DB`), the strong hits and the
  silences. No library and no paid call. `toSoundWords` places a transcription's words in the span's time (a trend's
  spoken "no ... yes" as markers) and `describeSoundMap` reads the map and its words in one short paragraph for a chat.

## 0.55.0

- **Pictures planned under a separate voice.** `planVoicePictures` places each stretch's clips (a sentence of a
  voiceover over muted clips) under the voice with the shots changing only on its breaks (`findVoiceBreaks`: a
  sentence's end, a comma or dash, a pause of `PHRASE_GAP_SECONDS`; a word's edge only when nothing else fits the
  footage), at `VOICE_PICTURE_PACE` (shots of 1.5 to 4 s, about 2.5 s), every clip once when the stretch is long enough,
  clips played in turn when their footage is short, and each shot from its clip's steadiest window. Pure: the caller
  lays the shots over its voice.
- **A clip's motion, measured.** `measureFootageMotion` runs one ffmpeg pass (10 fps, 64 px, grey frame difference)
  and answers a `MotionProfile` (the mean difference per 0.5 s); `findSteadiestStart` picks the stillest window of a
  shot's length, clear of the clip's earlier shots where it can. `buildMotionArgs`, `parseMotionLog` and
  `toMotionProfile` are exported for callers that run ffmpeg themselves.

## 0.54.0

- **A hook title's place label never touches its title.** The gap under a hook title's `place` row is now
  `HOOK_PLACE_GAP_EM` of the title's size (`getHookPlaceGap`): 0.12 on a card and 0.3 with `style.backdrop:
  "highlight"`, whose marks reach above their lines by the heading font's content area and their padding (an adopting
  app's first-line mark covered the place's letters). The layout (`getTitleContentSize`, new `isMarked`), the render
  (the place row's `margin-bottom` in px) and the draft use the same gap, so a highlighted hook title with a place is
  0.18 of its size taller, and a card's render gap (0.12 of the place's size before) matches the draft's. Locked on real
  pixels in Chromium and libass (`tests/hook-place-clear-of-title.test.ts`), also for a heading face with a 1.45 em
  content area.

## 0.53.2

- **A checklist without a side sits on the frame's axis.** `style.list_layout: "checklist"` with no `style.side` used
  to hug the safe zone's left edge (in a 1080 px reels frame 84 px from the left, about 270 px from the right), so it
  stood left of the captions under it. Its card now centres on the frame's vertical axis, as a stacked list without a
  side, a note and the captions do (`getCentredLeft`); one wider than the centred span is pushed inwards only as far
  as the safe zone needs. The resolved list's `box` is its card and carries `isCentred: true`; the render's clip gets
  the `center` class. `side: "left"` and `"right"` are unchanged. The draft and the render move together (both draw
  from `getChecklistLayout`), locked by `tests/new-overlays-match-render.test.ts`.

## 0.53.1

- Dependencies (#1692): `hyperframes` 0.10.12 (was 0.9.102) and `satori` 0.64.3 (was 0.63.2), both still pinned
  exactly. They pin `undici` 8.13.0 and `fflate` 0.7.5, so `npm audit --omit=dev` no longer reports the kit and the
  README drops the accepted-risk table and its `overrides`. OG images render with the same layout; glyph edges move
  by a pixel, so the snapshots were re-recorded. `playwright` ^1.65.2.

## 0.53.0

- **An audio recording is read on its own.** `inspectRecordingFile(path)` probes a voiceover recorded on a phone or a
  laptop (Voice Memos `.m4a`, a browser's `MediaRecorder` `.webm` or `.mp4`, `.wav`, `.mp3`, `.caf`) and answers its
  stream facts (`readRecordingProbe`: length, sample rate, channels, codec, container, bit rate), its quality
  (`measureAudioQuality`, one decode: integrated loudness and true peak (EBU R128), the loudest sample, a noise floor
  and a speech level from 50 ms windows, the seconds that touch full scale) and its warnings (`findAudioWarnings`:
  `silent`, `too_quiet` under -32 LUFS, `clipped` from 0.1 s at full scale, `noisy` with a floor over -50 dBFS or
  speech less than 20 dB over it; mono is no warning). A live WebM with no length in its header gets the decoded
  length. A file with a video stream (not an album cover) is refused with `reason: "has_picture"`, one with no sound
  with `no_audio`, one nothing decodes with `unreadable`. The measurement reads ffmpeg's lines as they come, so a long
  recording is never held as text. The footage probe (`probeFile`) and the music probe (`probeAudio`) are unchanged.

## 0.52.0

- **The probe reads when and where a clip was shot.** `readFootageProbe` (and so `probeFile`) now sets
  `probe.recording` from the container's tags (`readFootageRecording`): the recording time with the local offset an
  iPhone writes (`com.apple.quicktime.creationdate`, `shotAt: "2025-12-10T04:12:33+07:00"`), else `creation_time` in
  UTC; the position from `com.apple.quicktime.location.ISO6709` or Android's `location` (latitude, longitude,
  altitude); the device's make and model. Missing or odd tags read as null and never fail a probe; a camera clock
  before 1990 and a 0,0 position read as unknown. Read the original upload: ffmpeg drops the Apple tags when it
  remuxes. New exports: `readFootageRecording`, `parseRecordingTime`, `parseIso6709` and their types; `FootageProbe`
  gains the optional `recording`.
- **A place lookup names a position.** `createPlaceLookup({ reverseGeocode })` caches by position rounded to three
  decimals (about 110 m), shares one request among lookups of one spot in flight and sends requests one at a time at
  least a second apart; found places and known misses are cached, failures are not. `createNominatimGeocoder({
  userAgent, language })` asks OpenStreetMap Nominatim's `/reverse` within its usage policy and `readNominatimPlace`
  turns its answer into a `PlaceName` (`label` "locality, name", `country`, `countryCode`). New exports:
  `createPlaceLookup`, `createMemoryPlaceCache`, `createNominatimGeocoder`, `readNominatimPlace`, `getPlaceKey` and
  their types.

## 0.51.3

- **A cut between two film frames renders and drafts on the same frames.** The render's composition now changes the
  picture's zoom (and starts its camera, eased-zoom, Ken Burns and stutter moves) on the frame the picture changes
  segment, not at the exact second: the first frame of a segment no longer shows the last segment's zoom, and a
  `card`, `slide` or `push` no longer jumps on its first frame (its outgoing tail was zoomed twice). The draft cuts
  every segment to its film frames, so a long cut no longer drifts from the render by a frame per transition and a
  `pieces` draft no longer loses frames (each piece now states its frame rate at the output: under ffmpeg 7.1 a piece lost its last frame and the join overlapped the next one). New exports: `getSegmentFrames`, `getFrameTime`; `DraftSegmentPlan` gains
  `frame`, `frames` and `streamFrames`. A cut whose segments all start on whole frames renders as before.

## 0.51.2

- **A shrink late in a long draft drafts in flat memory under ffmpeg 7 too.** The window's transparent lead now comes
  from a source of its own: under ffmpeg 7.1 the `tpad` lead of 0.51.1 waited for the window's first frame, and a
  shrink at 135.8 s still ran a 1.5 GiB worker out of memory. The picture is unchanged.

## 0.51.1

- **A shrink late in a long draft drafts in flat memory.** The draft's window stream now starts at the film's first
  frame with transparent frames, so ffmpeg no longer holds every frame before the window (about 0.78 MB each at
  540x960; a shrink at 136.7 s ran a 1.5 GiB worker out of memory). The picture is unchanged.

## 0.51.0

- **A shrink aside** (README, "A shrink aside"): `kind: "shrink"` drops the picture and its captions into a centred
  window (72, 79 or 86 % of the frame by `style.size`, at the bottom or in the middle) on a `black`, `blur` or `brand`
  backdrop (`style.fill`), with optional rounded corners and tilt, cut in hard or with a `pop` (8 frames, eased in
  and out). It stays in one segment and shows alone. The draft draws it on the same rectangle as the render. New
  exports: `getShrinkRect`, `getShrinkStageVars`, `buildShrinkFilters`, `isPictureOverlay`, `OVERLAY_SHRINK_FILLS`,
  `SHRINK_SCALES`, `SHRINK_BOTTOM_SHARE`, `SHRINK_POP_FRAMES`, `SHRINK_BLUR`.
- Sound moment `shrink`. `overlayColors` on the draft's input (the `brand` fill's default).
- An EDL without a shrink renders and drafts exactly as before.

## 0.50.0

- **A keyword at the side** (README, "A keyword at the side, captions that give way"): `position: "side"` on a
  `keyword` places it in a column of 45 % of the safe width on its side, at the middle row of the room above the
  captions, wrapped to two lines and shrunk down to 0.75 of the `s` size before it is refused. `align: "center"` is
  refused with it. New exports: `SIDE_COLUMN_SHARE`, `MAX_SIDE_KEYWORD_LINES`, `SIDE_KEYWORD_MIN_SCALE`.
- **Captions that give way:** `captions_yield: true` on an overlay (not a `punch_in`) places it without the caption
  band and hides the captions while it shows: the render fades the caption layer out and back (0.15 s), the draft
  cuts the caption events out of its window. New exports: `getCaptionYieldWindows`, `getCaptionYieldTweens`,
  `withholdCaptionEvents`, `CAPTION_YIELD_FADE_SECONDS`.
- An EDL without them renders and drafts exactly as before.

## 0.49.0

- **More overlay animations** (README, "More overlay animations"): a `checklist` list layout whose boxes fill and tick
  on the points' words, a `sticker` (a drawn icon on a round badge that pops in, `OVERLAY_STICKER_ICONS`), a
  `progress` mark (`value/total` over a filling bar in a corner, outside the one-at-a-time rule but never on what
  shows with it), an `object_box` (corner brackets moving linearly from `anchor` to `anchor_to`), and `style.tilt` on
  a `punch_in` (up to 4 degrees, lowered to what the zoom covers). The draft draws each like the render.
- `overlaySpacingByKind` on a footage film: a kind's own spacing; two neighbours keep the smaller one.
- Sound moments `sticker`, `progress`, `object_box`, `list_tick`.
- An EDL without them renders exactly as before.

## 0.48.0

- **Seven more drawn transitions (RMA-6 of an adopting app):** `zoom_blur`, `slide`, `push`, `glitch`, `light_leak`,
  `spin` and `match_cut` join `whip`, `card` and `paper` in `CUT_TRANSITIONS` and `DRAWN_TRANSITIONS`, drawn by
  `buildDrawnTransitionFilters` alike in the draft and the render's picture (each compared frame by frame on ffmpeg).
  A segment's new `direction` (`TRANSITION_DIRECTIONS`, default `left`) steers a `slide` and a `push`; its new
  `match` (`TransitionMatch`) lays a `match_cut`'s incoming subject on the outgoing one's (`getMatchOffset`).
  `validateEdl` refuses either field on another transition; `diffEdl` names their changes. Each new transition is a
  `SOUND_EFFECT_MOMENTS` entry, so a film's `soundEffects.moments` can give it a sound. New exports:
  `TRANSITION_DIRECTIONS`, `DEFAULT_TRANSITION_DIRECTION`, `DIRECTED_TRANSITIONS`, `getDrawnTransitionStyle`,
  `getMatchOffset`, the types `DrawnTransitionStyle`, `TransitionDirection`, `TransitionMatch`, `TransitionPoint`.
  An EDL without the new values is drawn as before.

## 0.47.0

- **Sound effects under the cut's transitions and the overlays' entrances:** a segment's and an overlay's `sfx` in
  the EDL (`{ name, volume?, offset_seconds? }` or `none`, `sfxSchema`) and the film's defaults
  (`FootageSoundEffects`: a library of named files, the default sound of each moment, a volume and the share kept
  under speech) become cues (`planSoundEffects`, `SOUND_EFFECT_MOMENTS`, `SOUND_EFFECT_LEADS`) that the render's mix
  and composition and the draft's mix play (`soundEffects` on `renderFootage` and `renderFootageDraft`). A cue that
  starts inside speech plays at most `MAX_SOUND_EFFECT_UNDER_SPEECH` (0.25): at least 6 dB under the voice. A name
  without a file plays nothing and is logged (`describeSoundEffects`). A draft without a mix stage premixes the
  effects into its speech track. Without `soundEffects` nothing changes.
- `createElevenLabsSoundEffectsProvider` (`eleven_text_to_sound_v3`, `getSoundEffectSeconds` keeps a length within
  0.5 to 30 s) generates a library sound; `SoundEffectsProvider` is the provider's shape. The kit never calls it on
  its own.

## 0.46.0

- **A punch-in composes with its segment's own zoom (RMA-2 of an adopting app):** `resolveEdlOverlays` no longer
  refuses a `punch_in` on a segment with a `camera` (a framing, a still full frame or a move) or a `kenburns` zoom;
  its scale multiplies that zoom, lowered so the peak stays within `MAX_CAMERA_SCALE` (1.6, past it the source shows
  its pixels; at a 1.6 framing it adds nothing and is still not refused). A punch-in on a `stutter` segment is drawn
  over its tight framing too, and one starting inside the stutter's wide frames is refused with when they end. The
  draft multiplies a stutter's zoom by its punch-ins (before, it dropped them); the render sets a moving zoom (a
  camera move, Ken Burns) times its punch-ins at every film frame (`getComposedScaleSets`) in place of their tweens,
  which would overwrite each other; a punch-in over a still zoom keeps its two tweens. New exports:
  `getComposedScaleSets`, `getSegmentTightestScale`, `getKenBurnsFactor`, `isSegmentZoomMoving`. An EDL whose
  punch-ins sit on segments without a zoom of their own draws exactly as before.

## 0.45.2

- **Normalized clips shared across films:** `prepareFootage` takes `normalizeCacheDir` (a folder, or a function that
  names one per clip). A clip the build folder lacks is restored from there when an entry holds the same source bytes
  (SHA-256) with the same trim, fit and frame (and the same normalized format version), as a hard link (a copy across
  file systems), with no ffmpeg run; a clip normalized now is stored there under a temporary name and renamed into
  place. `PreparedClip.normalizeCache` says `hit` or `stored` with the entry's key; a `log` line names each hit. The
  encoder settings stay out of the key, as they stay out of the build's stamp. A build clip restored earlier is
  removed before ffmpeg writes a new one, so a re-normalize never writes through the link into the entry. New
  exports: `getNormalizedCacheKey`, `getNormalizedCachePath`, `restoreNormalizedClip`, `storeNormalizedClip`.
  Without the option nothing changes.

## 0.45.1

- **A clip recorded in one channel plays on both (issue #1385):** a stereo clip whose sound lives in one channel only
  (a wireless lavalier receiver in stereo mode with one transmitter: voice left, a dead right channel) kept its
  stereo in the speech chain, so the draft and the render played the voice in the left ear only. `prepareClipSounds`
  now measures every clip's channels first (`buildChannelMeasureArgs`, `readChannelRmsDb`, `getChannelBalance`); a
  clip whose quieter channel is under -70 dBFS RMS and at least 30 dB under the other (`ONE_SIDED_CHANNEL`) has its
  live channel copied onto both (`getChannelFoldFilter`) before the pre-gain is measured and the sound is extracted.
  `ClipSound.channels` says what was done and the `log` gets a line per folded clip (`describeChannelFold`). Real
  stereo, mono and silence keep their exact arguments.

## 0.45.0

- **The draft sets every line on the render's baseline:** libass sets a line's baseline `usWinAscent` below its top,
  a browser half the leading plus the content area's ascent; for a brand font whose win ascent stands far above its
  typo ascent (a display serif's 1.3 em over 1.0 em) every heading line stood about 0.375 em lower in the draft: a
  place card's title fell onto its subtitle, a keyword's last line hung out of its card. `DraftFont` reads
  `drawnAscentEm` and `drawnDescentEm`; every overlay line placed by its top or its middle moves by
  `getDraftLineShift` or `getDraftMiddleShift` (both 0 without the draft's fonts, as before).
- **The draft fits captions to `captionMaxLines` as the render does:** a chunk's font shrinks in 1 px steps, down to
  `CAPTION_MIN_FONT_SCALE` of the box's size, until it takes at most that many lines (`fitDraftCaptionPlace`); a
  fitted size gets a caption style of its own. Before, a long chunk took three lines at the box's size in the draft
  and two smaller ones in the render.
- The draft-versus-render regression test runs a second scenario: a heading font with a raised win ascent and
  captions limited to two lines, tops and feet within 1 % of the frame.

## 0.44.0

- **The draft runs every animation at the render's pace:** at the same second a counter showed 2734 in the draft and
  2797 in the render. The kit's curves were not GSAP's: GSAP's `powerN` is of degree N + 1, so `power2.out` is
  `1 - (1 - t)^3`, not `1 - (1 - t)^2`; `OVERLAY_EASES` now compute `power2.out`, `power3.out`, `power2.in` and
  `expo.out` exactly as GSAP 3 does, which also moves the draft's dropped letters, pops and list growth onto the
  render's curve. A counter in the draft shows the render's value in every frame (`getCounterValueAt`,
  `getFrameSteps`) instead of a step every tenth of a second; typed letters are one render stagger apart
  (`getTypingStep`, `getTypingTimes(start, text, speed, firstIndex)`), so a second line no longer drifts; a wipe's
  card, text and accent panel move along the render's ease, one `\t` per frame (`getEasedClipTags`), not in a straight
  line. A regression test seeks the render's composition in Chromium and reads the draft's ASS at the same seconds:
  the counter's value, the typed letters and the wipe's opening agree within one frame.
- `OVERLAY_TYPING_DELAY`, `getTypingStep`, `getTypingTimes` and `getFrameSteps` are exported.

## 0.43.0

- **The draft draws every overlay card in the render's size and shape:** with the draft's fonts, a keyword's and a
  lower third's card is laid out as the render's CSS lays it out (`getSideTextLayout`): its text broken inside the
  box, the card as wide as its widest line (the whole box once it wraps) and as tall as its lines plus padding, a
  keyword's `.12em` accent edge under it, a lower third's accent dot before its text; each line is its own event one
  CSS line (1.15 em) below the last, so libass's own line pitch no longer stretches them. A counter's card fits its
  number, the `.3em` gap and its unit (`getCounterCard`) and follows the number while it counts. A highlighted hook
  title's marks hug each line's text and its font's content area (`DraftFont.contentArea`, from `hhea`, or the typo
  metrics with `USE_TYPO_METRICS`); a highlighted keyword's mark is one block round all its lines
  (`getKeywordMarkBlock`), as the render's flex item is. Without `fonts` the draft draws the estimated cards as before.
- **The card an app reports is the render's:** `getDrawnOverlayCard(overlay, measure)` with
  `createOverlayTextMeasure(loadFootageDraftFonts(brand.fonts))` answers the laid-out card of a keyword, a lower third
  and a counter (at its final value), and where a highlight's marks show. Without a measure it answers as before.
- A regression test draws a fixture cut (highlighted hook title and keyword with a wipe, wrapping keyword card, lower
  third, place cards `size: s` and `subtitle_size: m`, counter) in Chromium and through libass: every card and mark
  within 1 % of the frame, the text on as many lines, and the reported card within 1 % of the render's.

## 0.42.0

- **The draft draws every text at the render's size:** libass sizes a font by `usWinAscent + usWinDescent`, a
  browser by its em, and the draft passed the render's CSS px to libass unchanged, so every brand font came out
  smaller in the draft than in the render (Open Sans 0.73x, a font with taller win metrics less still; DejaVu Sans
  0.86x). The new `DraftFont` (`createDraftFont`) reads a font's `assScale` and measures lines in CSS px;
  `loadFootageDraftFonts(brand.fonts)` gives the body, heading and interface fonts, and `buildFootageDraftCaptions`
  takes them as `fonts`: every `Fontsize` and `\fs` is then converted (`toDraftAssSize`), letters are spaced as the
  render's `letter-spacing` (`\fsp`, the style's `Spacing`; the values are now shared constants,
  `CAPTION_LETTER_SPACING_EM`, `CAPTION_RIBBON_LETTER_SPACING_EM`, `OVERLAY_LETTER_SPACING_EM`), a caption pill
  breaks its words by their CSS widths, and a keyword or a lower third wider than its box is broken into the lines
  the render's card breaks it into (its lines from the box's left, as the render's). `renderFootageDraft` passes
  them. Without `fonts`, `buildFootageDraftCaptions` writes the sizes as before. A regression test draws a fixture
  cut in Chromium and through libass and holds every text's box within 2 % of the frame, on as many lines.
- Not yet the render's in the draft: the card shapes and heights around wrapped text, a lower third's dot, a
  multi-line text's line pitch, and the caption fit to `captionMaxLines`.

## 0.41.0

- **A list stays until its last point is said:** a list whose points come in on their words (`item_words`) or seconds
  (`item_at`) was held to 8 s from its start, so a slowly said list (8 to 12 s from the first point to the last) had
  to end before its last point. Such a list now stays up to `MAX_OVERLAY_SECONDS` (8 s) after its last point:
  `readEdl` no longer refuses its `duration` above 8 s, and `resolveEdlOverlays` refuses one that ends more than 8 s
  after its last point is said (`a list stays at most 8 s after its last point (said at … s); it ends at … s, … s
  after it`). A list without timed points, and every other kind but a hook title, keeps 8 s from its start. The new
  `hasTimedPoints(overlay)` says which lists the longer reading applies to.

## 0.40.0

- **A list's points in the order they are said:** an `item_words` word took its occurrence over the whole cut, so a
  point whose word was also said before the list (a question in the opening sentence) came in with the first point, at
  the list's start, and the next point looked late. A point's word and its `occurrence` now count from the list's
  start (one frame of tolerance); only a word the list never reaches still counts over the whole cut, as before, so no
  list that resolved before is refused now. `getListItemStarts` never brings a point in before the one ahead of it
  (an `item_at` or words out of order come in with that point).
- **Every earlier chip ticked:** `getChipCoveredTimes` covered a chip only when the very next point came in after it,
  so of two points that came in together the first kept its number for good while the later ones turned into ticks.
  A chip is now covered at the first later second any point comes in after it: once a point leads, every point before
  it carries its tick, in the draft and the render.

## 0.39.0

- **Every place card on the frame's axis:** a place card whose subtitle did not fit the span centred on the frame, even
  at its `s` step, was measured in the whole safe zone and pushed against its wider (right) side, up to 3.6 % of the
  width off the axis (a 22-character subtitle at size `l` with the `all` preset spanned 8 % to 83.9 %); a longer one was
  refused. In the centred span a place card's subtitle now shrinks down to `MIN_OVERLAY_SUBTITLE_PX` when its `s` step
  is above it, then wraps to two balanced lines (`subtitleLines` on the resolved overlay, drawn by the draft and the
  render; `subtitle` keeps the whole text), and its title may shrink two more steps. Every title up to 28 and subtitle
  up to 40 characters with words now sits on the axis, at every size and subtitle size, on every frame of its
  animation; a card that fitted the centred span before keeps its exact box. Only a title of one word too long for
  two lines is still refused.
- **Chips centred while the list comes in:** the chips already shown used to stand in their final places of the full
  row, so a first chip alone sat where the row would start, far left of the axis (11 % to 34.6 % of the width), until
  every point was in. The chips shown are now always a row of their own on the frame's axis: `getListCardsByItem`
  gives each step's row centred (`chipAxis` on a resolved list, the frame's axis), each chip enters at its place in the
  row it joins, and the chips already shown ease aside to their new places as the next point comes in (0.35 s,
  `power3.out` in the render, three eased steps in the draft, the badge and its tick moving with the chip). Points
  on the same second come in together and the row widens once (`getListStops`). With every point in, the row is
  exactly as before. A row of chips too wide for the span centred on the frame at `LIST_CHIP_MIN_FONT_SIZE` may now
  shrink there down to `LIST_CHIP_CENTRED_MIN_FONT_SIZE` (32 px at 1080 px wide) so it sits on the axis instead of
  against the wider side of the safe zone (three points at size `l` with the `all` preset spanned 11 % to 83.9 %).

## 0.38.1

- **Badged chips shrink instead of refusing:** an explicit `chips` list that fitted one row before 0.38.0 could be
  refused once its chips gained number badges, because the row stopped shrinking after a title's three steps. A row
  of chips asked for explicitly now keeps shrinking, a step at a time, down to `LIST_CHIP_MIN_FONT_SIZE` (36 px at
  1080 px wide) before it is refused; `auto` still falls back to the stack after three steps.

## 0.38.0

- **Centred overlays on the frame's axis:** a centred overlay (a hook title, a place card, a search bar, a counter, an
  end word, a centred list or keyword, a row of chips) is centred on the frame, as the captions are, not on the
  platform safe zone, whose sides differ (60 px on the left, up to 150 px on the right) and put every centred card
  about 45 px left of the middle. A card wider than the span centred on the frame (the wider side on both edges) is
  measured again in that span (smaller or on more lines); only one that cannot fit there either keeps the whole zone
  and sits as near the axis as the zone allows, so nothing that fitted before is refused. New helper
  `getCentredLeft`.
- **Chips as a countdown:** a list drawn as `chips` always comes in one point at a time (on `item_words` or `item_at`
  when given, else spaced automatically). Each chip carries a round accent badge with its number before its point;
  when the next point comes in, the earlier chip steps back (its point at `LIST_CHIP_COVERED_OPACITY`, 55 %) and its
  number gives way to a tick drawn in, so the newest point leads. Draft and render alike. The badge takes room
  (`LIST_CHIP_BADGE_EM`, `getChipBadgeSize`), so a row may be drawn a step smaller to fit; `getChipParts`,
  `getChipTickPoints` and `getChipCoveredTimes` answer the parts and times.
- **The note on the axis by default:** a `note` without `style.side` sits on the frame's axis, leaning half as much
  (a resolved note's `side` is then `"center"`); `left` and `right` keep their place and tilt.

## 0.37.0

- **Draft in pieces:** `renderFootageDraft` takes `assembly`: `"pieces"` (the new default) draws the picture
  `segmentsPerPiece` segments per ffmpeg run (default `FOOTAGE_DRAFT_PIECE_SEGMENTS`, 4) and joins the pieces with the
  captions burned in once, so its memory is one piece's whatever the number of cuts; `"single"` keeps the one ffmpeg
  run, its command byte for byte as before (a test pins it), whose memory grows with every cut (a 146 s cut of 51
  segments from 1080x1920 sources needs about 3.8 GB). A piece that starts on a fade or a drawn transition draws the
  segment before it and cuts it away, so both assemblies give the same frames at every border. The result names its
  `assembly` and `pieces`. A failed piece's step is `The footage draft's piece N of M` (one run's stays
  `The footage draft`). An app that wants the old behaviour passes `assembly: "single"`.
- **Memory estimate:** `estimateFootageDraftMemory({ edl, frame, assembly, segmentsPerPiece })` answers the decoders
  of the draft's largest ffmpeg run and its peak working memory by the kit's estimate (250 MB plus about 70 MB per
  decoder of a 1080x1920 source), for an app that warns before a draft its worker cannot hold.
- **New builders:** `planFootageDraftPieces`, `buildFootageDraftPieceArgs`, `buildFootageDraftJoinArgs`,
  `FOOTAGE_DRAFT_ASSEMBLIES`, types `DraftPiece`, `FootageDraftAssembly`, `FootageDraftMemory`.
- **Tests:** `tests/draft-assembly.test.ts` compares both assemblies frame by frame on a cut with every transition and
  a split screen, and measures each ffmpeg run's peak memory: drafts of 51 and 150 cuts in pieces stay at one piece's,
  where one run grows with the cuts.

## 0.36.2

- **Security (CodeQL `js/bad-code-sanitization`, #1245):** the dropped-letter tween writes its letter turns into the
  composition's script as a number array literal (each value a finite number) instead of `JSON.stringify`. The
  rendered script is unchanged.
- **Dependencies:** a fresh install resolves `hyperframes`' `hono` (4.13.16 or newer) and `@hono/node-server` (2.1.6 or
  newer) past seven advisories (#1246, #1247, #1249-#1253); the kit's own ranges are unchanged, so an app runs
  `npm update hono @hono/node-server` to pick them up.

## 0.36.1

- **Fix:** `HAND_FONT.file` and `FOOTAGE_DRAFT_FONT.file` are joined to their module's own path instead of being built
  from a URL relative to `import.meta.url`. A bundler (Turbopack in a Next.js server) turned that URL into an asset
  object that `fileURLToPath` refuses, so since 0.36.0 (where the EDL's validation reaches the hand font through the
  split screen) every server page importing the kit failed while loading it. A test keeps that pattern out of the
  kit's sources.
- **Tests:** `tests/bundler.test.ts` builds a small Next.js app (Turbopack, the settings the README asks of an app)
  against the kit compiled from its sources and installed in the app's own `node_modules`; its server page imports
  both entry points, validates a cut and checks both fonts on disk. A module that cannot load under the bundler now
  fails the kit's own suite instead of an app's end-to-end tests.
- **Bundling:** the file system calls that take a path computed at run time (the footage cache, the tool and font
  files, the render's copies) carry `turbopackIgnore`, so a Next.js app that links the kit from source no longer
  traces its whole project.

## 0.36.0

- **Ribbon captions:** `CAPTION_STYLES` gains `ribbon`: the cards are cut like the highlight pill's and no word is lit;
  each card's words are bold capitals of the brand's locale, every wrapped line on its own flat strip of
  `captionBackground` in `captionText`, the block turned `captionRibbonTilt` degrees about its middle
  (counter-clockwise positive, -10 to 10, default `CAPTION_RIBBON_TILT` 4). The render wraps the strips with
  `box-decoration-break: clone` in a turned caption box (`getRibbonCaptionCss`), the draft draws one strip and one
  centred line per line turned by `\org`/`\frz`; `captionEntrance` applies to it as to the pill. The glyph check reads
  the capitals. A film with another style composes and drafts exactly as before.
- **New exports (ribbon captions):** `CAPTION_RIBBON`, `CAPTION_RIBBON_TILT`, `CAPTION_RIBBON_MAX_TILT`,
  `getCaptionRibbonTilt`, `getRibbonCaptionExtent` (how far a turned block reaches above and below its foot),
  `toCaptionDisplayText` and the type `RibbonCaptionExtent`.
- **Split screen:** an EDL segment's new `split` field (`{ layout: "split3", bands: [3 × { clip, start, label, focus? }] }`)
  stacks three shots in horizontal bands, each with a handwritten label and a drawn curved arrow, a thin line between
  the bands. One SVG layer (`getSplitLayerSvg`, the kit's hand font) rasterised by resvg (`renderSplitLayerPng`,
  `writeSplitLayers`) and one band filter builder (`buildSplitScreenFilters`) serve the draft (`splitLayers`) and the
  render's picture (`PicturePiece.split`, `splitLayer`), so both show the same picture. `validateEdl` refuses a band's
  missing or short clip, a split with a camera, Ken Burns, a zoom or stutter cut, a split as the cut's last segment, a
  fade or drawn transition right after one, a label wider than half the frame and (with caption bounds) captions that
  would cover a label (`findSplitCaptionProblems`; `getSplitCaption` places them in the middle band).
  `resolveEdlOverlays` keeps overlays off a split; `composeFootage` without a picture throws on one. An EDL without a
  split draws exactly as before (a picture piece carries `split` only for a split).
- **New exports (split screen):** `SPLIT_LAYOUTS`, `SPLIT_BANDS`, `MAX_SPLIT_LABEL_CHARACTERS`, `splitSchema`,
  `getSplitBandHeights`, `getSplitPlaces`, `getSplitArrowPaths`, `getSplitLayerSvg`, `renderSplitLayerPng`,
  `writeSplitLayers`, `getSplitLayerInputArgs`, `buildSplitScreenFilters`, `getSplitCaption`, `findSplitLabelProblems`,
  `findSplitCaptionProblems` and the types `EdlSplit`, `EdlSplitBand`, `SplitLayout`, `SplitBandPlace`, `SplitBox`,
  `SplitScreenFiltersInput`; `EdlCaptionBounds.frameWidth`.
- **Draft tools:** `DRAFT_FILTERS` also asks for `vstack`.

## 0.35.0

- **Drawn transitions:** `CUT_TRANSITIONS` gains `whip`, `card`, `paper` and `stutter`. `whip` (14 frames), `card`
  (13) and `paper` (12) play the outgoing segment on under the incoming one like a `fade` and blend the two through
  one filter builder in the draft (`planFootageDraft` `drawn`) and the render's picture (`PictureFadeTail.kind`), so
  both draw the same frames; `stutter` holds the full frame for 5 frames, then its still camera or 150 %
  (`getSegmentScales`, the draft's zoom, two `tl.set`s in the composition). `validateEdl` refuses a drawn transition
  on a segment not longer than its frames, and a stutter on a moving camera, a Ken Burns zoom or a segment of 5 frames
  or fewer. An EDL without them draws exactly as before (a picture tail names a `kind` only for a drawn transition).
- **New exports (drawn transitions):** `DRAWN_TRANSITIONS`, `DRAWN_TRANSITION_FRAMES`, `WHIP_OUT_FRAMES`, `PAPER_FADE_FRAMES`,
  `STUTTER_FRAMES`, `STUTTER_SCALE`, `FRAME_TIMING`, `isDrawnTransition`, `getTransitionOverlapFrames`, `getCardFrame`,
  `buildDrawnTransitionFilters` and the types `DrawnTransition`, `DrawnTransitionFiltersInput`.
- **Draft tools:** `DRAFT_FILTERS` also asks for `gblur`, `geq`, `rotate`, `blend`, `noise`, `interleave` and `hstack`.
- **Text devices:** new overlay kinds `note` and `end_word`, `style.backdrop` (`card` or `highlight`) on a keyword and
  a hook title, and the `drop` entrance (keyword, hook title, end word). A note is a handwritten paper card whose words
  come in as they are said, or a torn `strip` that grows in and types its capitals (`style.note_style`), with an
  optional hand-drawn `style.tick`. An end word is one big handwritten line at the top for the film's last moment
  (0.5-2 s); it shares the hook title's band: one title at the top at a time, nothing on it. The draft and the render
  draw all of them alike. An EDL without them renders exactly as before.
- **The kit's handwriting:** `HAND_FONT` (Caveat SemiBold, SIL OFL 1.1, subset to Latin with every Polish letter) ships
  in `fonts/`; the render copies it to `assets/fonts/hand.ttf` and the draft into its fonts folder, only when a note
  card or an end word is drawn. `measureHandText` and `getHandFontAssSize` measure and size it.
- **Changed messages:** two title-band overlays at once are refused as "one title at the top at a time" (was "one hook
  title at a time"); a typing speed is refused unless the entrance types, the kind is a search bar or a note strip; a
  text overlay shorter than 1 s is refused as "stays at least 1 s (only an end_word stays shorter)".
- **New exports (text devices):** `OVERLAY_BACKDROPS`, `OVERLAY_BACKDROP_KINDS`, `OVERLAY_NOTE_STYLES`, `MIN_END_WORD_SECONDS`,
  `MAX_END_WORD_SECONDS`, `MAX_OVERLAY_NOTE_LENGTH`, `MAX_OVERLAY_END_WORD_LENGTH`, `HAND_FONT`, `isTitleBand`,
  `isHandFontNeeded`, `timeNote`, `wrapNoteText`, `getNoteColors`, `getDropLetterTimes`, `getDropOffsetAt` and the
  types `OverlayBackdrop`, `OverlayNoteStyle`.

## 0.34.0

- **A segment's camera:** an EDL segment may carry `camera: { from, to, ease, seconds?, anchor? }`: its framing (1 is
  the full frame, up to `MAX_CAMERA_SCALE` 1.6) and a slow move over it (a push-in, a pull-out, a settle that eases
  back to the full frame), `linear` or `out` (`power1.out`), over the whole segment or its first `seconds`, about an
  `anchor` (e.g. a face's centre; default 50 % across, 42 % down). The draft draws it with `zoompan` (a still framing
  with a crop) about the anchor, the render with a GSAP tween and the anchor as `transform-origin` (per segment on the
  one picture video). A cross-fade's outgoing tail is held at the zoom its camera reached. Refused beside a Ken Burns
  zoom or a zoom cut (`validateEdl`); a camera move or a change of framing ends a shot for overlays, and a `punch_in`
  on a camera segment is refused. An EDL without cameras renders exactly as before.
- **A fade's own length:** a `fade` segment may set `fadeFrames` (1-30, `MIN_FADE_FRAMES`, `MAX_FADE_FRAMES`) over the
  film's `edit.fadeFrames`, in the draft, the picture and the render (`getSegmentFadeFrames`); refused on another cut.
- **New exports:** `cameraSchema`, `CAMERA_EASES`, `CAMERA_ORIGIN`, `MAX_CAMERA_SCALE`, `getCameraOrigin`,
  `isCameraMoving`, `getCameraMoveFrames`, `getCameraMoveSeconds`, `getCameraGsapEase`, `getCameraScaleExpression`,
  `getCameraScaleAt`, `toTransformOrigin`, `isSameCamera`, `describeCamera`, `getSegmentFadeFrames` and the types
  `EdlCamera`, `CameraEase`, `CameraAnchor`. `diffEdl` names camera and fade length changes.
- **Keyword alignment:** `style.align` on a keyword (new `OVERLAY_KEYWORD_ALIGNS`, type `OverlayKeywordAlign`):
  `left`, `center` or `right`, where its card sits across the room it may take, in place of `style.side` (a keyword
  with both is refused). `center` puts the card in the middle with its text centred, in the render and the draft
  alike, a typed entrance included (a resolved keyword carries `isCentred`); `getDrawnOverlayCard` answers it. A
  keyword without either still sits on the right. A hook title or a place card keeps `center` or `left`; `right` on
  one is refused by name. `EdlOverlayStyle.align` widens to `OverlayKeywordAlign`.

## 0.33.0

- **The list card grows with its points:** a list's first point now comes in with its card (a staggered list's
  `itemStarts[0]` is the overlay's start), and its card grows to each next point as it comes in, eased out over
  0.35 s (`power3.out`, never past its size), in the render (width and height tweens, later points clipped by the card)
  and the draft (the card in three eased steps, a later point clipped to the growing card). An unstaggered list shows
  every point with its card at its start (before: an empty card, then its points 0.2 s later, 0.12 s apart).
- **Centred by default:** a list without `style.side` sits in the middle of the room it may take, its lines centred
  and drawn without bullets (`isCentred` on the resolved list). A list with a side keeps its side and its bullets.
- **Chips:** `style.list_layout` (new `OVERLAY_LIST_LAYOUTS`, type `OverlayListLayout`): `stack` (the default),
  `chips` (each point its own small card in one row centred in the room, in their final places, entering in turn from
  the left with the list's entrance; a row too wide shrinks like a title, at most three 10 % steps, else it is
  refused) or `auto` (chips when they fit one row, else the stack). Refused on another kind. A resolved list carries
  `chips` (each chip's box, px), and its `fontSize` is the chips' size. `getDrawnOverlayCard` answers the row's box.
- **New exports:** `LIST_CHIP_GAP_EM`, `getListCardsByItem` (the drawn boxes after each point comes in) and
  `getListItemTimes` (each point's film second).

## 0.32.0

- **Caption boxes for a stretch of film time:** an EDL may carry `captionRanges: [{ from, to, bottom?, top? }]` (film
  seconds, `to` excluded, at most 40, never overlapping): a caption chunk said in a range (any of its words) takes the
  range's box (px of the frame, as a segment's `caption`), over the box of its segment. Captions can clear something held up for part of a
  segment without moving the whole segment's captions or splitting the cut. The draft and the render place a chunk
  alike (new export `getCaptionPlaceAt(edl, time, base)`, used by `getCaptionChunkLayouts`); `findCaptionRangeAt`
  answers the range at a film second. A text overlay keeps clear of every caption box on screen while it shows (its
  segment's and each range's). `validateEdl` refuses an empty range, one past the cut's end, an overlap and (with
  caption bounds) a box off the frame; `diffEdl` names the change (`captions moved in 5.9–6.9 s`). New type
  `EdlCaptionRange`. An EDL without the field drafts, renders, validates and diffs as before.

## 0.31.0

- **New entrances:** `style.entrance` takes `pop` (92 % to 100 %, `power2.out`, 0.3 s, no overshoot), `rise` (up from
  5 % of the frame's height with a fade, 0.3 s), `blur` (14 px of a 1080 px frame to sharp, 0.3 s) and `wipe` (the card
  grows from the left under an accent panel, which then slides off to the right over the card and its text, 0.5 s) on
  every kind with a card (`OVERLAY_ENTRANCES_BY_KIND`; an arrow and a highlight keep `fade` and `none`).
- **Exits and easing:** `style.exit` (`OVERLAY_EXITS`: `auto` mirrors the entrance, `fade`, `slide`, `none`) and
  `style.easing` (`OVERLAY_EASINGS`: `smooth`, `snappy`). Without them, or with no entrance or `none`, an overlay
  leaves as before. Refused on a `punch_in`.
- **Per kind:** a list's `style.stagger` and `item_words` (one word per point; a word the cut does not say is refused
  as `item_words[i]`) or `item_at` (one film second per point), resolved to `itemStarts`; a place card's `style.pin` (`OVERLAY_PINS`) and
  `style.subtitle_delay` (up to `MAX_OVERLAY_SUBTITLE_DELAY`, 0.6 s), resolved to `pin` and `subtitleDelay` (a pinned
  card is taller by `getPlaceCardPinRow`; `getPlaceCardTimes` answers when the pin, the title and the subtitle come
  in); a keyword's `style.underline`. Each is refused on another kind.
- **One motion model:** `overlay-motion.ts` (`getEntranceMotion`, `getExitMotion`, `getEntranceScaleAt`,
  `getListItemStarts`, `OVERLAY_EASES`) feeds the render's tweens and the draft's ASS tags. The soft pill of a keyword,
  a lower third and a list without an entrance now eases with `power3.out` (was `back.out(1.7)`, which passed 100 %),
  and the lower third's dot with `power2.out`. The counter keeps its `power2.out` count, in the draft from the same
  curve.
- **Draft:** a pop scales about the card's middle (the position moves with the scale), a rise moves, a blur animates
  `\blur` (a shadow keeps its own), a wipe animates `\clip` with an accent panel, a staggered point, a delayed
  subtitle and a pinned card's title fade in from their own seconds, a dropped pin falls into place, an underline is
  drawn from the left. `DraftBoxEventsInput.blurTags` (new, optional) gives a box's drawings their blur motion.

## 0.29.0

- **The caption pill's entrance:** `FootageFilm.captionEntrance` (`none | fade | pop`, new `CAPTION_ENTRANCES` and type
  `CaptionEntrance`, also in `marketing.json`) sets how a highlight pill enters in the render, 0.16 s: at once, fading
  in, or fading in while it grows from 96 % to 100 % (`power2.out`, never past its size). Without it, the 14 px rise
  and fade as before (`getCaptionEntranceTween`). The draft draws no entrance, as before.
- **An underlined lit word:** `captionHighlightStyle: "underline"` keeps the word in `captionText` and draws a bar of
  `captionHighlight` under it for the 0.32 s it is lit (`CAPTION_UNDERLINE_EM`), in the render and in the draft (a
  rounded bar under the word over a drawn pill; libass's underline without a brand style). `text` and `box` draw as
  before.

## 0.28.0

- **Title cards fitted to their text and centred while they type:** a centred typed `hook_title` or `place_card` line
  now shows only what is typed, centred in its card, in the draft (no transparent rest) and the render (untyped
  characters take no room); the card keeps the whole title's width from the first letter. Before, the typed start sat
  left of the middle of an empty card. A centred typed line's letters appear as typed instead of fading in.
- **New style knobs:** `style.align` (`center | left`, hook title and place card; refused on other kinds) and
  `style.subtitle_size` (`s | m | l`, place card only). The subtitle is 0.42, 0.55 (default, was 0.42) or 0.7 of the
  title, at least `MIN_OVERLAY_SUBTITLE_PX` (44 px of a 1080 px frame), shrinking to fit its room but never below the
  `s` step, so every subtitle that fitted before still fits.
- **Text fit:** titles wrap to two balanced lines (`wrapOverlayTitle`) and, when two lines are not enough, shrink by
  `OVERLAY_TITLE_SHRINK` (0.9) at most three times before the refusal (now "... even at a smaller size"). The type
  steps of the two title kinds are wider: `hook_title` 50/64/82 (was 52/64/76), `place_card` 70/92/118 (was
  72/92/112); `m` is unchanged.
- **Brand padding on every card:** `ResolveOverlaysInput.style` (`Pick<BrandStyle, "padding">`) scales every overlay
  card's padding by `STYLE_PADDING_SCALES`; the resolved overlay carries `padScale` when it is not `m`, and
  `getDrawnOverlayCard`, the draft and the render follow it. `renderFootage` and the draft pass `brand.style`. New
  exports: `getOverlayPadding`, `getTitleContentBox`, `getTitleContentSize`, `wrapOverlayTitle`,
  `OVERLAY_SUBTITLE_SCALES`, `MIN_OVERLAY_SUBTITLE_PX`, `OVERLAY_TITLE_SHRINK`, `OVERLAY_ALIGNS`,
  `OVERLAY_ALIGNED_KINDS`, type `OverlayAlign`. The render pads a title card to where the draft draws its text.

## 0.27.0

- **One brand style for every box:** `FootageBrand.style` (new type `BrandStyle`: `cornerRadius` `none | s | m | l |
  pill`, `padding` `s | m | l`, `shadow` `none | soft`, `border` `none | thin`, optional `captionCornerRadius`) sets the
  corner of the caption pill, every overlay card, the end card's call to action and, through the new
  `PhotoCoverInput.cornerRadius`, the photo cover's pill and kicker box. Radii are px of a 1080 px frame (`s` 12, `m`
  22, `l` 36; `pill` half the box's height); a search bar stays a pill. The render applies them as CSS; the draft now
  draws a highlight caption chunk on a rounded pill that fits its measured text (new `createDraftTextMeasure`,
  `wrapDraftLine`: the draft font's own advances at libass's scale), with a soft shadow and a thin accent border as
  drawings, instead of libass's square box. An overlay may name its own card corner (`style.corner_radius`; refused on
  a `punch_in`, `arrow` and `highlight`). Without `style` every drawing is as before.

## 0.26.0

- **Overlays across a jump cut:** `resolveEdlOverlays` lets an overlay other than a `punch_in` run on across a cut
  inside one shot: the next segment plays the same clip, starts on a plain `cut`, neither segment has a Ken Burns zoom
  and both keep the same caption box, so the frame does not change. A list or a keyword on a talking head no longer
  has to end at the first pause cut. Across another clip, a transition, a Ken Burns zoom or moved captions it still
  stops, and the refusal names that cut and why (`runs 2 s past the cut at 4 s (segment "s2" plays another clip)`).
  A `punch_in` stays inside its own segment, a `hook_title` may still cross any cut. New export: `findShotBreak`.
  EDLs that resolved before resolve the same.

## 0.25.0

- **A keyword's, a lower third's and a list's card as drawn:** new export `getDrawnOverlayCard(overlay)` answers the
  card a drawn overlay shows, in px of the frame. For a keyword, a lower third and a list it is the card fitted to the
  widest line (`estimateTextWidth` plus the padding), on its side, as tall as the placed box; for every other kind its
  bounds (`getOverlayBounds`); null for a `punch_in`. Before, the only box an app could read for those three kinds was
  the whole width they may take, so a small keyword at the right edge reported a box across the frame. The draft now
  draws those three kinds as that rounded card (`OverlayShape`, 0.42 em, as the render's `.ov-card`) with their text
  over it (`OverlayPlain`, inset by the render's padding: 0.6 em across, 0.35 em down), a list's points one event each
  on the render's line height, so the draft shows the reported card. The draft's `Overlay` style (libass's square
  opaque box) is gone. Placement, refusals and the render are unchanged.

## 0.24.0

- **Travel overlays (`hook_title`, `search_bar`, `place_card`, `counter`, `date_stamp`) and style knobs on every
  overlay:** `edl.json` overlays take five more kinds: the hook's title at the top of the frame with an optional place
  label and a drawn pin (it may stay across cuts and beside another overlay, never under one), a search field whose
  query types in, a big place card with a subtitle, a number counting up to its value with a unit, and a small date
  stamp in a top corner. Every overlay takes optional `style` knobs, each checked against its kind: `position` (a
  lower third may sit at the top), `entrance` (`fade`, `slide`, `type`, `none`), `typing_speed` and its own
  `colors` (`card`, `text`, `accent`). Without knobs, every kind keeps its look, so stored EDLs render as before.
  The brand takes an optional interface font (`FootageBrand.fonts.interface`, the body font without one): labels,
  lists, the search query and the stamp are drawn in it, titles, keywords and numbers in the heading font, and the
  glyph check reads each overlay text against its own font (a keyword was checked against the body font before).
  The draft takes `brand.fonts.heading`, `brand.fonts.interface` and `brand.locale` for the overlays.
  `resolveEdlOverlays` refuses a title of more than two lines, a one-line text too wide for its card and an overlay
  on a hook title while it shows. New exports: the knobs' enums and bounds, `isTypedOverlay`,
  `getOverlayTextsByRole`, `getOverlayBounds`, `formatOverlayNumber` and `OVERLAY_FONT_ROLES`.

## 0.23.0

- **No one-word caption cards on request:** a footage film's new `captionMinWords` (2: never a one-word card) evens
  out short cards: a card shorter than it joins the card before it when the join fits (at most one word over the
  target and the new `captionMaxCharacters`), otherwise words move over from the card before; a short first card does
  the same with the card after it. `captionMaxWords` sets the words a card aims at (a brand's words per caption;
  default 4 for `highlight`, 6 for `phrase`). The three are in `marketing.json` too. `captionChunks` and
  `phraseChunks` take `minWords` and `maxCharacters` (`phraseChunks` also `maxWords`), and `balanceCaptionGroups` is
  exported. Without them every card is cut as before.

## 0.22.0

- **Overlays on words in the EDL (#1200):** `edl.json` takes an optional `overlays[]` of `punch_in` (an emphasis zoom
  on a word), `keyword`, `lower_third`, `list`, `arrow` and `highlight`, each on a transcript word (`at_word`) or a
  film second (`at`), in the brand's colours and fonts. The render draws them from markup adapted from HyperFrames
  registry blocks and vendored into the kit (no network); the draft draws them in the same place at the same time.
  `resolveEdlOverlays` refuses, with a reason each, what cannot be drawn cleanly (a word never said, past the cut or
  across a cut, two at once, closer than the film's new `overlayMinSpacing`, on the captions or outside the platform
  safe zone, a punch-in on a Ken Burns segment or inside a zoom ease). An EDL without overlays renders as before.
- **hyperframes 0.9.20** (was 0.9.6). The kit's render arguments and the capture summary it reads are unchanged.

- **The lit caption word can sit on its own box (#1199):** a footage film's `captionHighlightStyle: "box"` sets the
  word being said on a rounded box of the new brand colour `captionHighlightBox`, its text in `captionHighlightText`,
  with the text highlight's timing, without moving the line; the render and the fast draft draw it alike. The default
  `"text"` is unchanged. The two colour roles are optional (`OPTIONAL_COLOR_ROLES`), in `brand.colors` and
  `brand.tokensFrom.roles`; a `box` film without them is an input error. `getCaptionHighlightContrast(colors)` returns
  the lit text on its box and the box on the pill for the app to warn on; `getContrastRatio` is exported too.
- **A weak cover accent can be boxed instead of refused (#1199):** `renderPhotoCover({ accent: true, accentStyle })`
  with `"box"` sets the `kicker-title` kicker on an opaque accent box, and `"auto"` boxes it only when the accent reads
  under 3:1 as text. The result reports `accent: { style, contrast }`. The text style's refusal now also suggests
  `accentStyle "box"`.

## 0.21.2

- **The isolator hears a float clip sound's ranges unclipped (#1193):** with `speechPeaks: "float"`,
  `isolateSpeechRanges` cuts each range for the isolation provider as 32-bit float PCM (`pcm_f32le`), like the clip
  sound itself, so a peak above full scale reaches the provider instead of being clamped by a 24-bit cut. The
  whole-clip path already sent the float file. The default (`ceiling`) keeps 24-bit ranges as before. A range keeps
  the sound's two channels, so its level is the same in both formats and cached ranges stay valid.
  `buildRangeAudioArgs` takes `{ peaks }` as a fourth argument.

## 0.21.1

- **A composition never names a remote file (#1191):** `composeFilm` and `composeFootage` throw when an asset is an
  `http(s)://` or protocol-relative address (`assertLocalReferences`), instead of letting hyperframes download it at
  render time. hyperframes' download helper is its only use of the `undici` it pins, so the `npm audit` finding on
  that `undici` stays unreachable. Every composition the kit builds itself is unchanged: its assets were already
  local. The README's "npm audit" section says why each audit finding does not apply.

## 0.21.0

- **The photo cover can carry the brand accent (#1188):** `renderPhotoCover({ accent: true })` sets the kicker of
  `kicker-title` in `colors.accent`, or the `pill` box in the accent (opaque) with the label in `foreground` or
  `background`, whichever reads better. Off by default: a cover without it is byte for byte the same. Another layout
  with the accent, or an accent under 3:1 against the scrim (kicker) or the label (pill), is an error
  (`MIN_COVER_ACCENT_CONTRAST`, from `/og`).

## 0.20.0

- **The mouth-click detector is exported for moving a cut past a click (#1182):** `findMouthClicks({ mono, sampleRate,
  offset, words })` returns the impulses outside the speech protection zone (`clicks`), each word's bound on the real
  sound (`words`: the wider of the transcript's bound and where the 10 ms energy falls 20 dB under the word's peak)
  and `isQuiet(stretch)` (no 10 ms window above −45 dBFS once the clicks' samples are left out). The rules are in
  `MOUTH_CLICK_RULES`: 1 to 25 ms, 2-10 kHz energy more than 12 dB over the ±50 ms median, not periodic, over within
  its length; protected are the word bounds ±80 ms and every stretch above −45 dBFS. No audio is changed.
- **A `repair` declick level with a minimum pause, the energy protection zone and limits (#1183):** `speech.declick:
  "repair"` repairs the same impulses only in pauses of at least 150 ms after the guard, outside the protection zone,
  at most 25 ms per repair (crossfades included), 3 a second and 1 % of the track (`DECLICK_REPAIR_RULES`); the
  impulses over a limit are left and counted in `DeclickReport.skippedLimit`, which the log line names. `gentle` and
  `strong` are unchanged (their reports carry `skippedLimit: 0`). New: `findRepairs`, type `DetectorDeclickLevel`;
  `findImpulses` and `DECLICK_SETTINGS` take `gentle` or `strong` only.

## 0.19.0

- **The speech pre-gain says what it reached, and can reach the target on peaky speech (#1181):** quiet phone speech
  with a few short peaks was held by the −3 dBTP ceiling around −26 to −28 LUFS instead of −23, silently.
  `ClipSound.preGain`, `IsolatedSpeech.speechPreGain` and `TranscribeOutcome.speechPreGain` answer `on_target`,
  `held_by_peak_ceiling` or `peaks_over_ceiling` with `inputLufs`, `inputTruePeakDbtp`, `reachedLufs` and
  `truePeakDbtp` (or `silent`, or `shared` for a non-talking clip), and the `log` names every held clip. The opt-in
  `speechPeaks: "float"` (`FootageRunOptions`, `IsolateSpeechRangesOptions`, `prepareClipSounds({ peaks })`) raises
  the clip to the target by the same single linear gain and writes its sound as 32-bit float WAV, so the peaks cannot
  clip; no limiter or gate touches the speech. New: `getSpeechPreGain`, `describeSpeechPreGain`, types
  `SpeechPreGain`, `MeasuredPreGain`, `SpeechPeaks`. Additive: `gainDb` and `speechGainDb` stay.

## 0.18.0

- **The speech declick repairs impulses and no longer gates speech (#1170):** `speech.declick` `gentle` and `strong`
  lowered the pauses between transcript words by 15 or 20 dB; the transcript's boundaries are 20 to 60 ms off the real
  sound, so the gate lowered decays and onsets and was heard as hoarseness and pumping. Now the stage changes no gain:
  nothing within ±80 ms of a word is touched, and each single impulse in a longer pause (a burst under 12 ms) is
  replaced by least-squares AR interpolation with a 3 ms crossfade on each side; every other sample is unchanged. The
  default stays `off`. Breaking for apps that import the stage's internals:
  - `DeclickReport` is `{ level, impulses, repairs }` (`repairs`: each repaired impulse's `start` and `end` in
    seconds); `gateDb` is gone, and the log line lists the repair times;
  - `getGateWindows`, `getDeclickGain`, `DECLICK_GATE_FADE`, `DECLICK_IMPULSE_DB`, `DECLICK_WORD_WINDOW` and
    `DeclickSettings.gateDb` / `crossfadeSeconds` are removed; new are `getRepairZones`, `repairSpan`,
    `getArPolynomial`, `DECLICK_WORD_GUARD`, `DECLICK_CROSSFADE`, `DECLICK_AR_ORDER` and `DECLICK_AR_CONTEXT`;
  - `DECLICK_MAX_IMPULSE` is 12 ms (was 30 ms).

- **Where the cover's text and focus landed (#1172):** `PhotoCover` answers `textBox` (the drawn text with its shadow,
  the box the fit check measured, `{ left, top, right, bottom }` in pixels with right and bottom excluded; null for
  layout `photo`) and `focusPoint` (`{ x, y }`, the focus point on the cover after the crop). The new
  `isPointUnderCoverText(cover, point, marginPx = 0)` tells whether a point lies under the text, so an app can warn when
  the caption covers the photo's subject without re-deriving the kit's layout rules. Types `CoverBox` and `CoverPoint`.
- **Read an uploaded font file (#1174):** `readFontFileInfo(data)` answers a `.ttf`, `.otf`, `.woff` or `.woff2`
  file's family, format, weight (static, or a variable `wght` range), the CSS weight a `brand.fonts` file takes,
  style, and whether captions, the footage draft and OG images (the photo cover included) can use it, with a reason
  code when not. A `.woff2` file says it is not usable for the cover (Satori does not read it), so an app refuses it
  at upload. `findMissingCharacters(data, characters)` runs the glyph check on a file directly. Both are exported
  from `.` and `./og` and return error values, never exceptions.
- `readCharacterMap` reads WOFF2 files too (their tables are Brotli-decompressed), and a file it cannot read says
  "not a TrueType, OpenType, WOFF or WOFF2 font".

- **A footage end card of any length and a short logo card (#1173):** a footage film's `endCard` takes `seconds`
  (1-3, default 3, so today's films are unchanged); `getFootageFilmSeconds`, the paid-step estimate and the dry run
  follow it, and a shorter full card plays its entrances faster. `endCard.layout: "logo"` draws a short brand card:
  the brand's background fading in over `fadeSeconds` (default 0.2), the logo (the card's own `logo`, `.svg` or `.png`
  with alpha; else `brand.logo`; else the brand name) and an optional `line`, inside the 9:16 platform safe zone, for
  `seconds` (default 1.5), with the music fading out over the whole card to the film's end (`buildMusicArgs` takes
  `fadeOutSeconds`). The glyph check covers the line. New exports: `FootageEndCard`, `FullFootageEndCard`,
  `LogoFootageEndCard`, `getEndCardSeconds`, `getEndCardTexts`, `getLogoCardBox`, `DEFAULT_END_CARD_SECONDS`,
  `DEFAULT_LOGO_END_CARD_SECONDS`, `DEFAULT_LOGO_END_CARD_FADE_SECONDS`. The footage pipeline now copies the logo with
  its own extension (`assets/logo.png` for a PNG).

## 0.17.0

- **Cached speech ranges land at the pre-gained level (#1159):** since the speech pre-gain (#1139) `isolateSpeechRanges`
  lays every cleaned window over the clip's pre-gained sound, but a range cached from the un-gained sound kept its old
  level, so the voice dropped by the clip's pre-gain (about 17 dB on a quiet phone clip) inside that window. Now:
  - a bought range records the gain of the sound it was cut from next to its cached file
    (`<path>.gain.json`, `{ "inputGainDb": <dB> }`; `getSpeechRangeGainPath`, `formatSpeechRangeGain`,
    `readSpeechRangeGain`). Commit it with the cached file;
  - each laid window is raised by the clip's pre-gain minus that gain. A cached range without a record is told apart by
    its loudness against the same range of the clip's pre-gained sound (`getRangeInputGainDb`, `buildRangeMeasureArgs`),
    so ranges bought before 0.16.0 and with 0.16.0 both land right. Cache keys are unchanged: nothing is bought again;
  - each range answers the `gainDb` it was raised by (`LaidRange.gainDb` in `buildRangeLayArgs`), and
    `IsolatedSpeech.speechGainDb` and `TranscribeOutcome.speechGainDb` (optional in the type, always answered) give each
    clip's pre-gain in dB, so an app that lays its own cached ranges over the speech map can apply the same correction.

- **Photo cover layouts (#1163):** `renderPhotoCover` takes `layout` (`PHOTO_COVER_LAYOUTS`: `photo`,
  `title-bottom`, `title-center`, `title-top`, `kicker-title`, `pill`), `kicker` (at most 40 characters, drawn by
  `kicker-title` above the caption) and `tone` (`light`: light text over a dark scrim, the default; `dark`: dark text
  over a light scrim). Each layout keeps its text to its part of the centre 4:5 band (the lower half, the middle third
  or the upper half), measured on the drawn pixels, and refuses text that does not fit. The scrim follows the text
  (from the bottom, from the top, a stripe behind a centred title); the `pill` label (at most 32 characters) sits in a
  rounded box of the dark colour instead. An overlong kicker or pill label, a character the fonts cannot draw in either,
  a layout without the text it needs and a text its layout does not draw are errors. Without `layout` a call draws what
  it drew in 0.16.0.

## 0.16.0

- **Provider failures carry structured details (#1141):** a failed answer of a footage provider (`TtsResult` with
  `ok: false`) carries `providerFailure` next to `error`: `{ kind, status, code, message, requestId, isRetryable }`,
  `kind` one of `refused` | `rate_limited` | `unavailable` | `timeout` | `connection`. The ElevenLabs speech to text,
  voice isolation and music providers set it on every failed request (the HTTP status, the provider's code and
  message from the body's `detail`, truncated, the `request-id` header; a missing key is `refused` with code
  `missing_api_key`). `isRetryable` is true for 5xx, 408, 429, a timeout and a failed connection. Every field is safe
  to log; `describeProviderFailure` gives one line. `error` keeps its sentences; `providerFailure` is optional, so a
  custom provider still compiles.
  - `isolateSpeechRanges` asks a range again only when its failure is retryable (a 400 `audio_too_short` is asked
    once), and a `failed` outcome carries `providerFailure` (null when the provider gave none).
  - `FootageFailure` gets `{ kind: "provider", provider }` for a failed speech to text, voice isolation or music call;
    `isRetryableFootageFailure` follows `provider.isRetryable`. A provider that gives no details still answers
    `process`. An exhaustive `switch` on `failure.kind` needs the new case.
- **A lossless, pre-gained speech chain (#1139):** quiet phone speech is no longer encoded lossily before its gain.
  `transcribeFootage` (and `--placeholder`) extracts each clip's sound from its source with the normalize step's own
  seek and length into `audio/<clip>.wav` (24-bit, 48 kHz stereo), pre-gained right away to about -23 LUFS with its
  true peak at or under -3 dBTP (`prepareClipSounds`, `SPEECH_PRE_GAIN`; a non-talking clip takes the talking clips'
  mean gain, so a b-roll's own sound keeps its relation to the speech). The Voice Isolator and speech to text get that
  WAV, on the whole-clip path and in `isolateSpeechRanges` (ranges cut to WAV, laid to `audio/<clip>.ranges.wav`); the
  cached cleaned voice is decoded to `audio/<clip>.isolated.wav`. The speech chain writes float WAV throughout
  (`speech.raw.wav`, `speech.declicked.wav`, `speech.wav`; `getSpeechChainFiles`, the composition plays
  `assets/speech.wav`), so the film's final AAC is the only lossy encode. `buildSpeechArgs`, `buildLoudnessArgs`,
  `buildRangeLayArgs`, `buildRangeAudioArgs`, `buildAudioArgs` and the declick encode pick the codec by the output's
  extension (`getAudioCodecArgs`: `.wav` lossless, `.flac`, else MP3), so an app's own `.mp3` names still work. The
  speech map now points at those WAVs instead of the normalized clips. Cache keys are unchanged: nothing is bought
  again, and a cleaned voice bought earlier (from the un-gained sound) is reused as it is.
- **`mixLoudness.audioBitrateKbps`** (192 to 512, default 192): the finished sound's AAC bitrate; `buildMixArgs` takes
  `bitrateKbps`.
- **The footage draft plays at the render's loudness (#1143):** `renderFootageDraft` runs the render's sound chain:
  the speech track's loudness pass (`loudness`) after its cut and declick, then the render's mix stage over speech and
  music (`mixLoudness`, its `attempts`, `warnTolerance` and true peak ceiling), whose AAC is copied into the draft. A
  draft of quiet speech (about -40 LUFS at the source) no longer plays near -32 LUFS against the render's -14.
  `FootageDraft` gains `loudness` (as measured, `warning` on a near miss) and `mix` (what the stage did); a mix that
  misses its target fails the draft with `{ kind: "loudness" }`, as it fails the render. `onProgress` reports the
  items `loudness` and `mix`. `buildFootageDraftArgs` takes `mix` (an encoded mix to copy). The draft's speech files
  take the render's names (`getSpeechChainFiles`).
- **Speech ranges reach the Voice Isolator's minimum input (#1140):** a range shorter than the provider accepts is no
  longer sent, refused three times and left uncleaned.
  - `IsolationProvider.minSeconds`: the shortest input the provider accepts; the ElevenLabs provider declares 4.6 s
    (`ELEVENLABS_ISOLATION_MIN_SECONDS`).
  - `planSpeechRanges` plans source ranges: ranges of a clip at most `mergeGap` seconds apart (default 2) are merged
    into one; with `minSeconds`, a range still shorter is widened symmetrically with the clip's own context to the
    minimum plus `minPad` (default 0.4 s), and `range.heard` keeps the part the cut hears, which is all that is laid.
    A range that cannot reach the minimum is marked `skip` and never sent (`outcome: { kind: "skipped" }`).
  - `isolateSpeechRanges`, `estimateSpeechRanges` and `estimateFootageFilm` (`isolate: "segments"`) plan with the
    provider's minimum and take `mergeGap` and `minPad`; the estimate prices exactly the ranges sent and marks a
    skipped one (`skipped`, at 0).
  - A range refused on every attempt leaves no cut file under `<buildDir>/audio/ranges/`.
  - `createFakeIsolationProvider({ minSeconds })` refuses a shorter input with `audio_too_short`.
  - **Cache keys:** merged and widened ranges are new ranges, so ranges an app has already paid for per segment are
    not found again. Pass `mergeGap: null` to keep the per-segment ranges (short ones are still widened when the
    provider declares a minimum).
- **`renderFootage` reports how hyperframes captured the frames (#1145):** the rendered value carries `capture`
  (`{ path, gpu, seconds, isEncodeStreamed, fallbackHint }`, null when hyperframes printed no summary), read from
  hyperframes' summary line, so an app can log or alert on a render that took the slower screenshot path.
  `readHyperframesCapture(lines)` parses hyperframes' output on its own. The README's "Footage films in a worker"
  says that `lowMemory: true` pins screenshot capture (about 30 % slower on one CPU). Code that builds a
  `RenderedFootage` itself now needs `capture`.
- **A video cover from a photo (#1137):** `renderPhotoCover({ photo, size, focus, caption, colors, fonts, quality })`
  draws a vertical video cover (1080×1920 by default) from a JPEG or PNG (path or bytes): scaled to cover and cropped
  around `focus`, EXIF orientation applied, with an optional caption in the brand's heading font over a soft scrim,
  kept in the lower half of the centre 4:5 band (`getCoverBand`). An overlong caption and a missing glyph are errors.
  Returns `{ jpeg, width, height, bytes }`. New dependency: `jpeg-js` (pure JavaScript JPEG encoder).

## 0.15.0

- **The footage film's mix is bounded:** `buildFilmMixArgs` pads to the film's length (`apad=whole_dur`), trims and
  caps the output (`-t`), and throws on a length that is not a positive number. A CI run once wrote an unbounded
  90 GB mix until the disk was full.
- **Footage failures name their kind (#1126):** a failed `FootageResult` (`renderFootage`, `finishFootage`,
  `renderFootageFilm`, `prepareFootage`, `renderFootageDraft`, …) carries `failure` next to `error`, so an app can
  tell a gate miss from a failure worth retrying without reading the sentence:
  - `{ kind: "loudness", loudness }`: the film's mix or the finished film misses `mixLoudness`; `loudness` is the
    last measurement (`{ integrated, truePeak }`), null when the mix measures silent after its gain and limiter;
  - `{ kind: "publishable", problems }`: the finished file fails the container, profile or fast start checks;
  - `{ kind: "input" }`: the film, its EDL, fonts, files or settings cannot be used as given;
  - `{ kind: "process" }`: anything else (a process that exited, the network, the disk).
  `isRetryableFootageFailure(failure)` is true for `process` only. `error` keeps its sentences. A failed ffmpeg step
  still throws and an abort still rejects with the signal's reason. Code that builds a footage failure itself now
  needs `failure`.
- **`isolateSpeechRanges` keeps going past a refused range (#1127):** one refused range no longer throws away every
  range already bought in the call.
  - A refused range is asked again: `retry: { attempts, delaysMs, wait }` (default 3 attempts after 1 s and 2 s), the
    wait stopped by `signal`.
  - A range refused on every attempt keeps the clip's own sound in its window; the others are laid and the call
    answers `ok`. Only a cancel throws. `IsolatedSpeechRange.outcome`: `cached` | `bought` (`attempts`) | `failed`
    (`error`, `attempts`) | `not_bought`.
  - Every join between the clip's sound and a cleaned window is a linear crossfade (`fadeMs`, default 15;
    `getSpeechRangeFades`): on a constant-level clip under a half-level window no sample steps by more than 0.01.
    `buildRangeLayArgs` takes `{ fadeMs }`.
  - `chargeItem(range)` names a range's charge item (default the clip id); `rangeCache(range, clipKey)` points the
    block and `estimateSpeechRanges` / `estimateFootageFilm` at an app's own cached ranges.

## 0.14.0

- **The footage mix converges at a fixed ceiling, before the frames (#1124):** on high-crest, transient-rich speech
  (quiet phone speech raised by the speech chain, clicks and plosives) the mix stage moved the gain and the limiter's
  ceiling together, the limiter took back what the gain added, and the film failed after every frame was rendered.
  Now:
  - the ceiling starts 1 dB under `truePeak` and moves only by an encode's measured true peak excess (the codec's
    overshoot), never with the loudness;
  - the gain is solved at that ceiling on uncompressed passes of the chain (one decode of the sound, no encode;
    secant steps, a step by the miss where the limiter makes the loudness fall with the gain, at most 6 passes), so
    the encode lands where the pass measured, and a retry shifts the aim by the codec's measured drift;
  - the chain ends in a 16 kHz low-pass and the AAC encoder cuts at 16 kHz: the limiter's fast gain moves left high
    frequencies on every click that AAC turned into up to 3.4 dB of overshoot, now within about 1 dB;
  - **the film's sound is mixed by ffmpeg** (speech, music, the whoosh and pop cues, as the composition plays them),
    brought to the target, encoded and gated **before hyperframes renders a frame**, so a mix that misses fails in
    seconds; the final pass muxes it under the picture (hyperframes' own sound is no longer used for the finished
    mix; `mixLoudness: false` still keeps it).
  On the issue's fixtures master took 2 and 4 encodes or failed after 4; every fixture now finishes in at most 2
  (most in 1).
- `mixLoudness.attempts` (1 to 6, default 4): how many encodes the stage may take.
- `mixLoudness.warnTolerance` (at least `tolerance`): a finished mix outside `target ± tolerance` but inside
  `target ± warnTolerance`, under the true peak limit, finishes with `loudness.warning` (a sentence naming both values,
  also logged) instead of failing. The true peak limit has no band.
- `FinishedFootage.loudness` carries `warning` (null when the mix is inside its tolerance); `mix` carries `encodes`.
- With `keep: "speech"`, a mix inside the window shrunk by 0.1 LU (through the limiter) gets no gain; a miss is aimed
  0.45 LU inside the edge (`MIX_AIM_EDGE_MARGIN`).
- **Changed exports:** `getFirstMixAttempt`, `getNextMixAttempt`, `getLimiterSlope`, `MIX_LIMITER_SLOPE`,
  `MIX_LIMITER_SLOPE_MAX` and `MIX_RETRY_EDGE_MARGIN` are gone; `getFirstMixCeiling`, `getNextMixCeiling`,
  `getMixAim`, `getNextGainProbe`, `getBestGainProbe`, `solveMixGain`, `getLoudnessVerdict`, `getMixAttempts`,
  `MIX_LOWPASS_HZ`, `MIX_GAIN_PRECISION`, `MIX_GAIN_PROBES`, `MIX_AIM_EDGE_MARGIN`, `getFootageSfxCues` and
  `buildFilmMixArgs` are new. `getMixFilter` ends in the low-pass, `buildMixArgs` adds `-cutoff 16000`,
  `buildLoudnessMeasureArgs` and `measureLoudness` take an optional filter, and `buildFinishArgs` maps a given
  `audioFile` even when the render has no sound.
- Docs: the README's Install section also covers the `undici` 7.25.0 that hyperframes pins (high in `npm audit`) and
  gives one `overrides` entry for it and `fflate`.

## 0.13.2

- satori 0.63.2 (was 0.35.1, still pinned exactly, #254). satori 0.36 and later size boxes like CSS's default
  `content-box`, so a `width` or `100%` no longer included the padding and the OG templates ran past the frame; every
  element now carries `boxSizing: "border-box"`, and the four snapshots render the same layout (only anti-aliasing
  differs).
- Docs: the README's Install section explains the `fflate` 0.7.3 audit finding that comes with satori and the
  `overrides` entry that lifts it.

## 0.13.1

- hyperframes 0.9.6 (was 0.9.5): `HYPERFRAMES_VERSION` follows; the fixture and footage film renders pass unchanged.

## 0.13.0

- **The mix stage's retries pay back what the limiter takes (#1095):** with `mixLoudness.keep: "speech"` and loud,
  percussive music, a retry aimed at the window's edge while the same retry lowered the limiter's ceiling, the limiter
  took part of the gain back, and the mix fell past the edge again until the film failed after 4 encodes (about one
  such mix in four). A retry now models the limiter: the loudness it takes grows with how hard it is driven (gain
  minus ceiling), at a slope fitted from the encodes so far (0.5 LU per dB until two encodes spread, at most 0.7), and
  the gain is solved for the loudness the mix will have at the new ceiling. With `keep: "speech"` the gain stays while
  that loudness is 0.3 LU inside the window and otherwise aims 0.3 LU inside the edge it would miss. The first encode is
  unchanged, so a mix that meets the target at once gets the same gain. **Changed export:**
  `getNextMixAttempt(tries, inputI, target)` now takes every encode so far (`MixTry[]`, oldest first) and the render's
  measured loudness instead of one attempt and its measurement. New exports: `getLimiterSlope`, `MIX_LIMITER_SLOPE`,
  `MIX_LIMITER_SLOPE_MAX`, `MIX_RETRY_EDGE_MARGIN` and the `MixTry` type.

## 0.12.0

- **A declick stage in the footage speech chain (#1084):** a footage film's `speech: { declick: "off" | "gentle" |
  "strong" }` (`marketing.json` `speech.declick`, default `off`) cleans mouth clicks and lip smacks between words in
  `renderFootage` and `renderFootageDraft`, between the cut speech track and its loudness pass. A gate lowers the speech
  outside each word's window (± 40 ms, 20 ms fade outside it) by 15 or 20 dB, and impulses under 30 ms outside the
  words (a jump in the 2-8 kHz band above its running median, 15 or 9 dB) are lowered by 30 dB with a 5 or 8 ms
  crossfade. The rendered result and the draft carry `declick: { level, impulses, gateDb } | null`, and the stage logs
  the count. `off` (also an absent setting) runs no extra pass, so existing films sound the same. Exported:
  `declickSpeech`, `declickSamples`, `findImpulses`, `getDeclickGain`, `getGateWindows`, `getRunningMedian`,
  `buildDeclickDecodeArgs`, `buildDeclickEncodeArgs`, `describeDeclick`, `getDeclickLevel`, `getSpeechChainFiles`,
  the `DECLICK_*` constants and the `DeclickLevel`, `DeclickReport`, `FootageSpeech` types.
- **Voice isolation per time range (#1087):** `isolateSpeechRanges(film, clips, edl, { buildDir, cacheDir, providers,
  isCommit, margin?, log?, onCharge?, onProgress?, signal?, onFfmpegFailure? })` cleans only the ranges the cut hears
  (each sound span ± `margin`, default 0.25 s, clamped to the clip), caches each by the clip's identity, the range in
  milliseconds and the provider, and lays the cleaned windows over the clip's own sound into one file per clip (mute
  inside each window, `adelay` the cleaned range, `amix normalize=0`; overlapping ranges switch at the middle of the
  overlap; a mono answer goes to both channels at full level). It answers the speech map `renderFootage` takes, and
  without `isCommit` lays only cached ranges. `estimateSpeechRanges` and `estimateFootageFilm`'s `isolate: "segments"`
  price the uncached ranges. `FootageCharge.range` and `FootageEstimateItem.range` name a range. New exports:
  `planSpeechRanges`, `getSpeechRangeWindows`, `getSpeechRangeCache`, `buildRangeAudioArgs`, `buildRangeLayArgs`,
  `DEFAULT_SPEECH_RANGE_MARGIN` and their types. Whole-clip `isolateVoice` works as before.
- **The finished mix can keep the speech's level (#1085):** `mixLoudness.keep: "speech"` (`marketing.json` and
  `FootageFilm.mixLoudness`, with `tolerance` in LU, default 1) applies **no gain** while the render's mix measures
  inside `target ± tolerance`, and otherwise only the smallest gain to that window (aimed 0.2 LU inside its edge). The
  speech, already at `loudness`, then keeps one level whatever the music volume, and a music volume step is heard as
  set; before, the gain to the target followed the music and moved the speech by 0.1-0.6 dB between two music volumes.
  The #1079 true peak limiter, encode, retries and gate run as before; the gate checks `target ± tolerance` (in both
  modes; without `tolerance` it stays 1 LU). New `mix: { measured, gainDb, ceilingDbtp, keep } | null` on
  `FinishedFootage` (so on `renderFootage`'s rendered result): the render's mix as measured and what the last stage
  applied; the log line names the window (`gain 0.0 dB (speech kept: -14.0 ± 1 LUFS)`). Also exported: `getMixGain`,
  `getMixTolerance`, `MixLoudnessTarget`, `FinishedMix`. Without the option nothing changes.
- **An EDL segment can move the caption box for its own captions (#1077):** `EdlSegment.caption: { bottom?, top? }`
  (px of the film's frame, as `CaptionLayout`) is merged over the film's caption box for the captions that start in
  that segment; `bottom` anchors by the foot and wins, `top` alone hangs the box from that top. A chunk that spans a
  cut keeps the box of the segment its first word starts in. The render (an inline position on the chunk) and the
  draft (an ASS style per moved box) draw the same box. `edlSchema`, the JSON Schema and `readEdl` take the field;
  `validateEdl` takes optional `captionBounds` and `readEdlFile` passes them, refusing an edge past the frame less one
  card; `diffEdl` names the move (`s4 captions moved`). New exports: `EdlCaption`, `EdlCaptionBounds`,
  `findSegmentAt`, `applySegmentCaption`, `getSegmentCaptionLayout`, `getCaptionChunkLayouts`, `getCaptionBounds`,
  `isSameCaptionPlace`; `readEdlFile` takes the project's `layout`. An EDL without the field renders as before.
- **The finished footage film holds its true peak (#1079):** `finishFootage` (and so `renderFootage` and
  `renderFootageFilm`) no longer trusts `loudnorm` before the AAC encode, which added 0.7-1.1 dB of inter-sample
  overshoot (a film with loud music measured up to +0.9 dBTP against a -1 dBTP limit). The mix's last stage is now one
  linear gain and a true peak limiter at 4x the film's rate (`alimiter`, delay compensated), encoded to AAC on its own
  and measured; while the encoded true peak is over `mixLoudness.truePeak` (or the integrated loudness is outside
  `mixLoudness.target` ± 1 LU) the ceiling is lowered by the overshoot plus 0.3 dB, the gain corrected, and the sound
  encoded again, at most 4 times (the first ceiling sits 1 dB under the limit). The final pass muxes it with
  `-c:a copy`, the picture untouched. The finished MP4 is then measured, and a film that still misses the target fails
  with `err(...)` naming both values instead of a version. New `loudness: { integrated, truePeak } | null` on
  `FinishedFootage` (so on `renderFootage`'s rendered result): the finished file's measurement, null without sound or
  for a silent mix; with `mixLoudness: false` it is reported, not held to a target. The log states the measured values
  instead of the targets. Also exported: `getMixFilter`, `buildMixArgs`, `getFirstMixAttempt`, `getNextMixAttempt`,
  `findLoudnessProblems`, `formatDb`, `MIX_ATTEMPTS`, `MIX_ENCODE_HEADROOM`, `MIX_LOUDNESS_TOLERANCE`, `MixAttempt`,
  `MixLoudness`; `buildFinishArgs` takes `audioFile`. Nothing to change for an app; an app that tests the old log line
  ("normalized to -14 LUFS") reads the new one.
- **The footage draft keeps no-break spaces in its captions (#1080):** a caption word joined with U+00A0 (a number and
  its unit, a short word and the next) reaches the draft's ASS as the hard space `\h`, so libass never wraps a line
  there, as the render's caption does not. Other white space still collapses to one space.
- **A caption card never ends on a word that keeps with the next (#1081):** a footage film's cards, `phrase` and
  `highlight` alike, in the render and the draft, no longer end on a one-letter word, a short preposition or a number
  torn from its unit. The cards are cut in film time (`remapWords`), so the rule also holds where a cut falls between
  the two words. A full card hands its kept tail to the next card (cards keep their word limit); a pause after a kept
  word does not end a phrase; punctuation still ends a card. The words come from the film's `captionKeepWithNext`
  (compared lower-case; `[]` keeps numbers only), else the language's `DEFAULT_CAPTION_KEEP_WITH_NEXT` (`pl`: `a i o u
  w z we ze na do od po za ku`, `en`: `a an the`); a number always keeps with the next word. `captionChunks(words,
  { maxWords, keepsWithNext })` and `phraseChunks(words, { keepsWithNext })` take the predicate (a number still means
  `maxWords`); screen films are unchanged. New exports: `CaptionChunkOptions`, `PhraseChunkOptions`,
  `CaptionWordsFilm`, `DEFAULT_CAPTION_KEEP_WITH_NEXT`, `getCaptionKeepsWithNext`, `getFootageCaptionChunks`,
  `splitAfterKept`. A Polish film's cards change where they ended on one of the default words.

## 0.11.0

- **The final pass can publish H.264 High from a draft render (#1068):** `finishVideo: { preset, crf, maxBitrate? }`
  on `renderFootage` and `renderFootageFilm` re-encodes the picture in the final pass instead of copying it: H.264
  High, yuv420p, at that x264 preset and CRF, capped at `maxBitrate` (`-maxrate`, with a `-bufsize` of twice the cap)
  when set. `quality: "draft", crf: 18` plus `finishVideo: { preset: "veryfast", crf: 20 }` gives High at a
  controlled size for about a quarter of the `standard` tier's encode. The loudness pass, fast start and cover stay
  as they are; the stage's progress follows the re-encode. Invalid values end the run with a sentence before anything
  is bought or built. New exports: `FinishVideo`, `findFinishVideoProblems`; `buildFinishArgs` takes `video`. Without
  the option nothing changes.

## 0.10.0

- **A failed footage ffmpeg step hands over what it ran (#1063):** `onFfmpegFailure` on `prepareFootage`,
  `transcribeFootage`, `renderFootage`, `renderFootageFilm`, `renderFootageDraft` and `cutFootageFilm` gets an
  `FfmpegFailure` for every failing ffmpeg step inside them, nested ones included (normalize, tone map LUT, cut
  frames, cut preview, speech, music, picture, final pass, cover): `step`, the exact `args` (`-progress` included),
  `cwd`, `code`, `signal`, the whole `stderr` (up to its last 2000 lines) and every `-i` input. The hook runs before
  the step throws and a returned promise is awaited. New export `writeFfmpegFailure(dir, failure, { signal })` writes
  `command.sh` (re-runs the command from its folder, the graph read from `filtergraph.txt`), `filtergraph.txt` (one
  chain per line), `stderr.log` and `inputs.json` (ffprobe of each input). Every failure also writes one `log` line
  with the step and its full command, with or without the hook. The thrown error text is unchanged. Also exported:
  `FfmpegFailure`, `FfmpegFailureHook`, `withFfmpegFailureReporting` and `runFfmpeg`'s `onFailure`, for a direct
  `runFfmpeg` caller; `formatFfmpegCommand`, `splitFilterGraph`, `buildFfmpegFailureScript`, `FFMPEG_FAILURE_FILES`.
  README "Footage films in a worker" says what to keep. Nothing to change for an app that does not pass the hook.

## 0.9.2

- **Drafts and renders with a `fade` work on ffmpeg 7.1 (#1057):** ffmpeg 7.1's `setpts` leaves a stream's frame
  rate unknown (1/0) and `xfade` refused it, so every `renderFootageDraft` and `renderFootage` whose cut has a
  `fade` failed (the footage worker recipe installs 7.1). Every stream into `xfade` now ends with `fps=30` (the
  draft's segments and `concat` joins, both streams of a picture piece); on ffmpeg 6.1 it passes the frames through.
  A fade right after a zoomed segment also failed on every ffmpeg: the zoomed tail came back a pixel or two narrower
  than the clip (1078x1920). It is now scaled back to the clip's frame. `buildPicturePieceArgs` takes a new required
  `frame` (the normalized clips' frame, `getFrame(film)`); an app that calls it directly passes it. Nothing to change
  for an app that only calls `renderFootage` or `renderFootageDraft`.

## 0.9.1

- **A draft render with `crf` keeps its picture (#1051):** the final pass of `renderFootage` copies an H.264 yuv420p
  picture in Constrained Baseline, Main or High (was High only). `quality: "draft"` encodes with libx264
  `ultrafast`, which writes Constrained Baseline, so a `draft` + `crf: 18` render was encoded a second time at
  `medium` and ended slower than `standard`; now it is copied (about 540 s instead of 858 s for the issue's 56.7 s
  film at one CPU). A picture outside those profiles is still re-encoded to High. `findFinishProblems` and the
  finish log line name the profile; new export `PUBLISHABLE_H264_PROFILES`.

## 0.9.0

- **The footage draft looks and sounds like the render (#1050):** `renderFootageDraft` follows the film's
  `captionStyle`: a `highlight` film gets the render's chunks of up to four words on an opaque box of
  `captionBackground`, in `captionText`, the word being said in `captionHighlight` for 0.32 s. New options `brand`
  (the `FootageBrand` the render takes: the body font's TrueType or OpenType file, named by its own family, and the
  caption colours; DejaVu Sans when the font has no such file) and `cacheDir` / `providers`: a `file` music source, or
  generated music already in the paid cache, plays ducked, looped and faded as in the render. The draft never calls a
  provider; the result gains `music` (`"none"`, `"played"`, `"not_cached"`) and `captionFont`, and the log says why
  there is no music. `buildFootageDraftCaptions` takes `film.captionStyle` and `colors`, `buildFootageDraftArgs` takes
  `music`. New exports: `findFootageMusic` (the render's music lookup, now shared), `chooseFootageDraftFont`,
  `readFontFamilyName`, `toAssColor`, `FOOTAGE_DRAFT_CAPTION_COLORS`, `FootageDraftMusic`, `FootageMusicLookup`.
  A call without the new options draws a `phrase` film exactly as before. README "A fast draft before the render":
  what the draft matches and what it leaves out.

## 0.8.0

- **A faster HDR tone map in footage normalize (#1037):** `normalizeFootage` (and so `prepareFootage`) tone-maps an
  HDR clip through a 3D LUT made from the same Hable curve instead of in float: the first HDR clip of a transfer runs
  the float chain once over a 65-point lattice and writes `tonemap-v1-<transfer>.cube` next to the normalized clip
  (about 7 MB, 0.2 s), and every clip then goes to 16-bit R'G'B', through `lut3d` (tetrahedral) to linear BT.709 and
  back to YUV. At one CPU with `ultrafast` a 1080×1920 HEVC 10-bit HLG clip normalizes in about 1.2 s per footage
  second instead of 1.6 s. The look is the float chain's (about 50 to 70 dB PSNR on in-gamut pictures); colours outside
  BT.709 are now clipped per RGB channel instead of in YUV, which keeps their hue. Clips already normalized are not
  made again. `buildNormalizeArgs` takes `toneMapLut` (the LUT's file name, resolved where ffmpeg runs) and keeps the
  float chain without it. `checkFootageTools` also requires `lut3d`. New exports: `ensureToneMapLut`,
  `getToneMapLutName`, `getToneMapTransfer`, `TONE_MAP_LUT_SIZE`, `ToneMapTransfer`. README: normalize time per
  footage second, and two CPUs for 4K HDR footage.

- **The footage render's encoder CRF (#1036):** `RenderFootageOptions.crf` (a whole number from 0 to 51) passes
  hyperframes' `--crf`, overriding the quality tier's CRF; the x264 preset stays the tier's. A one-CPU worker renders
  with `quality: "draft", crf: 18` (`ultrafast` at the published CRF) in about 6.9 s per second of film instead of
  11.7 s with `standard`. hyperframes 0.8.85 has no flag for the preset on its own. README "Footage films in a
  worker" lists the tiers and the trade-off (`draft` also captures JPEG 80).

## 0.7.0

- **Smooth cuts on handheld footage (#1025):** three options, all off by default, so existing films render as before.
  `edit.zoomEaseFrames` (0-15) eases a `zoom` cut into its scale (and back out) from the scale on screen before the
  cut, in `composeFootage` (a `power1.out` tween, on the one picture video too) and in the draft (`zoompan`); `getSegmentZoomEases` gives each
  segment's frames, and `DraftSegmentPlan` gained `startScale` and `easeFrames`. `edit.zoomPercent` now allows up to
  112. `edit.cutAudioFadeMs` (10-100, default 20) sets the speech track's fade at every cut, and
  `edit.cutAudioCrossfade` makes it a cross-fade centred on the cut that keeps the track exactly the cut's length;
  `buildSpeechArgs` takes them as a fourth argument (`getSpeechCutOptions(edit)`). `transitions.jump: "auto"`
  compares the frames around each jump cut when the cut is built and gives it `zoom` below `transitions.autoThreshold`
  (default 0.08) and `fade` from it up; the new async `cutFootageFilm` (used by `renderFootageFilm` and the CLI) does
  this and returns and writes (`cuts.json`) what each cut measured, and `chooseCutTransitions`,
  `measureFrameDifference`, `chooseCutTransition`, `findAutoCuts` and `buildCutFrameArgs` are exported. The sync
  `cutFootage` is unchanged and leaves auto jump cuts as plain cuts. `FootageTransitions.jump` is now a
  `JumpTransition` (`CutTransition` or `"auto"`).

- **The footage render fits a small worker (#1030):** `renderFootage` renders the cut's picture in film time
  (`assets/picture.mp4`: one short ffmpeg per segment, one after the other, cross-fades drawn in, encoded with the
  `normalize` encoder's preset and threads) and composes one `<video>` over it; zoom cuts and Ken Burns stay tweens on
  that video. hyperframes then extracts the film's frames with one ffmpeg instead of one per segment at once, and its
  Chrome holds one video. On a 45 s 1080×1920 film of 12 segments at one CPU the extraction peak falls from 970 to
  222 MiB and the capture's from 1716 to 1209 MiB; the render takes one extra encode of the cut (about 75 s here).
  During a cross-fade the outgoing tail now follows the incoming segment's Ken Burns (a few tenths of a percent).
  `composeFootage` takes the picture as `assets.picture`; without it the composition is as before. New options
  `workers` and `lowMemory` pass hyperframes' `--workers` and `--low-memory-mode`. New exports: `planFootagePicture`,
  `buildPicturePieceArgs`, `buildPictureConcatArgs`, `buildPictureList`, `getPictureFrames`. README "Footage films in a worker" states the
  memory a render needs.

- **The finished film's loudness, and the ducking's timing (#1031):** a footage film's final pass now measures the
  whole mix after the render and normalizes it in two passes of `loudnorm` (one linear gain; the picture is still
  copied, only the sound re-encoded) to `FootageFilm.mixLoudness` (`marketing.json` `mixLoudness`), by default −14 LUFS
  integrated and −1 dBTP true peak, so a film comes out at the platforms' level instead of whatever the speech plus the
  music summed to (−25 LUFS measured on a 50 s film before). A silent mix is left as it is; `mixLoudness: null`
  (`false` in `marketing.json`) keeps the mix as rendered. The log names the measured and the target loudness.
  `FootageMusic` takes optional `attack` and `release` (seconds, `marketing.json` 0-5) for the ducking, absent keeping
  0.25 / 0.5 (`getDuckingOptions`). New exports: `measureLoudness`, `getLoudnessFilter`, `LoudnessMeasureOutcome`;
  `buildFinishArgs` takes `{ audioFilter }`. A fully silent track no longer fails the loudness measurement (ffmpeg
  prints its offset as `inf`). Upgrading: films get louder by default; set `mixLoudness: null` to keep the old output.

- **Captions anchored by their foot and fitted to a line limit (#1026):** a caption box can be anchored by its bottom
  edge (`bottom` in `CaptionLayout` and in the `layout` override, px from the frame's bottom; it wins over `top`), so a
  card of more lines grows upwards and its foot stays put; the screen-recording film, the footage film and the footage
  draft all follow it (`getCaptionPositionCss`). The 9:16 caption presets now anchor the box this way at the zone's
  bottom margin: a one-line card sits at the zone's edge instead of about a line above it, and a three-line card no
  longer reaches into the platform's interface. A footage film's `captionMaxLines` (1-4) shrinks a longer card's font
  in the render, to 70 % of the box's size at most (`CAPTION_MIN_FONT_SCALE`); the draft keeps its size. The caption
  metrics are exported: `CAPTION_LINE_HEIGHT` (1.18) and `CAPTION_PILL_PADDING` (`{ y: 16, x: 28 }`).

- **Thread count for the footage draft (#1024):** `renderFootageDraft` and `buildFootageDraftArgs` take
  `threads`, passed as `-threads N` to every segment's decoder and to the encoder, and as `-filter_complex_threads N`
  to the filter graph. By default ffmpeg still picks its own threads, which follow the host's cores, not a
  container's CPU quota; a 1-CPU worker passes `threads: 1`. A value that is not a positive whole number throws, as
  `normalize.threads` does. On 4 visible cores a 40 s draft of 20 segments peaks at 433 MB with `threads: 1` instead of
  1119 MB.

## 0.6.0

- **Music files without an extension, and video beds (#1020):** the footage film's music file source takes the stored
  file's original name and content type (`{ kind: "file", path, fileName?, contentType? }`), so a file stored under an
  extensionless key (`@softure-ai/files`' `getStorageKey`) passes the type check that 0.5.0 added. With neither and no
  extension on the path, the type check is skipped and `probeAudio` decides (an audio stream and a duration).
  `MUSIC_FILE_TYPES` accepts the video containers `.mp4`, `.m4v`, `.mov` and `.webm` again, as 0.4.0 did: their sound
  is the bed, and the music track reads only the audio. `checkMusicFileType` treats a name without an extension as no
  name, so a storage key with a content type is checked by the content type.
- **A fast ffmpeg draft of a footage film (#1018).** `renderFootageDraft(film, clips, transcript, edl, { buildDir,
  output, width?, layout?, log, signal?, onProgress? })` writes a small (540 wide by default) fast-start H.264/AAC
  draft with the film's phrase captions, zoom cuts, cross-fades, Ken Burns b-roll and speech track, without hyperframes.
  Pure builders `buildFootageDraftArgs`, `buildFootageDraftCaptions`, `planFootageDraft`, `getFootageDraftFrame`; the
  shipped caption font `FOOTAGE_DRAFT_FONT` (`fonts/`, DejaVu Sans Bold subset with every Polish letter).
  `checkFootageTools({ needsDraft: true })` reports a missing `ass`, `xfade` or `zoompan` filter (`DRAFT_FILTERS`).
  `getCaptionSpans` and `getFootageCaptionLayout` are shared by the render and the draft; progress gains the `draft`
  stage; `runFfmpeg` takes `cwd`.
- **Faster footage normalize and cut preview on a small worker (#1015).** `buildVideoFilter` now drops frames to
  30 fps and scales to the frame (crop: covered and cropped; blur: fitted, the blurred background made from the fitted
  picture) before the HDR tone map, so its float stages run on frame-sized pictures: a 4K HLG clip normalizes about
  2x faster with the crop fit and 3x with the blur fit on one core. `buildCutPreviewArgs` seeks each segment's input
  (`-ss`/`-t`) instead of trimming from the clip's start: the same frames, about 5x faster for 20 segments of one
  100 s clip. The normalized format changed slightly, so clips normalized by an earlier version are made once more.
  New `normalize: { preset, threads }` on the run options (`NormalizeEncoder`, `X264_PRESETS`) trades the
  intermediate's file size for speed.
- **Footage renders check the disk first (#1014).** hyperframes refuses to render with under 1 GiB free in its temp
  folder or the build folder, which ended a run with `hyperframes render ended with code 1`. Now `renderFootage`
  checks both folders before the music, speech and assets steps and returns `not enough disk space to render: …`,
  naming the folder; `checkFootageTools` reports the same with a render (`tempDir` and `buildDir` options).
  `renderFootage`'s new `tempDir` reaches hyperframes as `TMPDIR` (created when missing). `findLowDiskProblems`,
  `getFreeBytes`, `getRenderTempDir` and `RENDER_MIN_FREE_BYTES` are exported.
- Docs: the README and the worker recipe say `TMPDIR` needs a data volume, not a small tmpfs, and name
  `PRODUCER_MAX_WORKERS` and `HYPERFRAMES_EXTRACT_CACHE_MAX_MB` for a CPU-limited container.
- **Key terms for a footage film's transcript (#1012):** `FootageFilm.keyTerms` and `footage[].keyTerms` in
  `marketing.json` pass names and brand words to ElevenLabs Scribe (keyterm prompting, one `keyterms` form field per
  term), checked against Scribe v2's limits (`SCRIBE_KEYTERM_LIMITS`: 1000 terms, 50 characters, 5 words),
  trimmed, deduplicated and sorted (`normalizeKeyTerms`, `getFilmKeyTerms`). `SttInput.keyTerms` carries them to any
  STT provider, and the fake STT records them in `calls`. The transcript's cache key includes the key terms only when
  there are any: existing cached transcripts keep their keys. `FootageRates.keyTerms` (optional) is the surcharge per
  second that `estimateFootageFilm` adds to transcription for a film with key terms, and `FootageCharge.keyTerms`
  counts the terms a speech to text call sent. Invalid key terms fail `transcribeFootage` and `estimateFootageFilm`
  before anything is probed or paid for.

## 0.5.0

- **Music beds from an upload (#996):** `probeAudio(path, { signal })` reads a music file with ffprobe as `{ duration,
  codec, sampleRate, channels, bitRate }` (`bitRate` null when the container reports none); a failure is
  `{ ok: false, reason, error }` with `reason` `no-audio-stream`, `no-duration`, `unreadable` or `unexpected-output`.
  `readAudioProbe(json)` is the pure reader. `checkMusicFileType({ fileName, contentType })` checks an upload against
  `MUSIC_FILE_TYPES` (`.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg`, `.oga`, `.opus`, `.flac` and their content types).
  `runFfprobe` is the shared ffprobe call. The README shows the upload check and how the bed is looped, trimmed and
  ducked under the cut.
- **Changed:** a footage film's `music.file` is now checked by the same rules in `prepareFootage`, right after the
  clips are probed: a file of another type (e.g. `.mp4`) or without an audio stream stops the run before anything is
  normalized or paid for. An app with such a bed converts it, e.g. `ffmpeg -i bed.mp4 -vn -c:a copy bed.m4a`.
- Docs: the README's `onCharge` points to `createFootageChargeRecorder` of `@softure-ai/metering`.

## 0.4.0

- **Natural editing for footage films (#898).** **Changed defaults:** cuts are hard cuts (`transitions: { jump:
  "cut", clip: "cut" }`), b-roll stays still, captions are plain phrases, and the end card plays no whoosh; set
  `transitions`, `edit.kenBurnsPercent`, `captionStyle: "highlight"` and `edit.endCardWhoosh` for the 0.3 look.
  - Sentences and retakes: `splitSentences` / `splitFilmSentences` (ids `s1`…), `findRetakes` (retake, false start,
    cut-off, with a reason; suggestions only), `buildEdl`'s and `renderFootageFilm`'s `keepSentences`,
    `getFootageSentences`. The CLI prints the suggestions after `--step=cut`.
  - EDL version 2: segment `id`, `audio: { clip, start, end, ownVolume }` (J/L-cuts, b-roll over speech; captions and
    ducking follow the sound), `validateEdl` (`findEdlProblems` stays as its alias), `diffEdl`, `getEdlJsonSchema()` and
    `schema/edl.schema.json`. Version 1 files are read and upgraded; the scored music's cache key ignores ids, so
    nothing is bought again.
  - `edit: { zoomPercent, fadeFrames, kenBurnsPercent, endCardWhoosh }` and `captionStyle` on the film;
    `phraseChunks`.
  - `extractFrames(file, { count } | { everySeconds }, { outDir, width })`: a contact sheet of a clip.
  - `captionPreset` and `CAPTION_SAFE_ZONES` (Reels, Shorts, TikTok, all); `findMissingCaptionGlyphs` runs on the
    caption and end-card fonts before the render and stops it on a missing letter.
- **Publishable footage films (#899).**
  - Loudness: the speech track is measured and normalized in two passes of `loudnorm` (default −14 LUFS, −1 dBTP)
    before the music goes under it; `loudness: { target, truePeak } | null` on `FootageFilm` (`false` in
    `marketing.json`). `normalizeLoudness` and its argument builders are exported.
  - A final pass over hyperframes' render: H.264 High, yuv420p, AAC 48 kHz stereo, `+faststart`, streams copied
    when they already match, checked with ffprobe (`findFinishProblems`, `readTopLevelBoxes`); progress stage `finish`.
  - A cover JPG next to the film, at `cover.at` or the middle of the first talking segment; `cover: null` (`false`
    in `marketing.json`) writes none.
  - `RenderedFootage` gains `bytes`, `width`, `height`, `durationSeconds` and `cover`, read from the written file;
    the CLI prints them.
- **Footage blocks for a server worker (#897).** **Breaking:** `probeFile`, `probeFootage` and `normalizeFootage` are
  async (they spawn without blocking the event loop), and `runFfmpeg` moved to `footage/process.ts`, async.
  - `FootageRunOptions` takes `signal` (an abort kills ffmpeg, ffprobe or hyperframes, removes the partial file and
    rejects with the signal's reason), `onProgress({ step, item, itemIndex, itemCount, done, total })` (seconds of
    media per stage, from ffmpeg's `-progress` and hyperframes' percentage) and `onCharge({ step, item, provider,
    units, credits?, cacheKey })` after each paid call; `renderFootageFilm` passes them through.
  - `estimateFootageFilm(film, { cacheDir, providers, rates })`: probes only, answers each paid step in seconds and
    in the caller's credits (`rates`), a cached step at 0. `findCachedStep(film, step, item, options)` checks the
    cache without network.
  - Providers take an optional `signal`; a transcript may carry `credits`, and isolation and music may return
    `{ audio, credits }` (a plain `Buffer` still works). ElevenLabs passes on its `character-cost` header.
  - `checkFootageTools()`: ffmpeg and ffprobe, the hevc decoder, the zscale and tonemap filters, hyperframes and its
    browser; the CLI runs it before `footage`. hyperframes' output now goes to `log`.
  - `docker/footage-worker.Dockerfile`: a worker image (Debian ffmpeg with libzimg, Chrome libraries, fonts,
    chrome-headless-shell), built and rendered in by CI; README "Footage films in a worker".

## 0.3.1

- The content of 0.3.0, which was never published: its release stopped at the gates (ESLint ran out of memory in
  `release.yml`) before publishing, and a tag is never moved.

## 0.3.0

- **Footage films (#886):** a second film kind, cut from filmed clips (a person talking to camera, b-roll) by their
  transcript. `footage[]` in `marketing.json` and `softure-marketing footage <film> [--step=transcribe|cut|render]
  [--commit] [--placeholder]`; see the README, "Footage films".
  - Clips (files or URLs) are probed (rotation, HDR, sound) and normalized: the film's frame at 30 fps, upright, HDR
    tone-mapped to SDR, `crop` or `blur` fill.
  - ElevenLabs Scribe transcribes with word times; Voice Isolator (optional), Music (prompt) and Video to Music
    (scored to the cut) are the other paid steps, each behind `--commit`, cached by content in `voice.cacheDir`.
  - The cut is an editable EDL (`edl.json`): fillers (per language) and long pauses cut, padding, maximum length;
    `cut`, `fade`, `zoom` and `whoosh` transitions, a slow zoom on b-roll; captions remapped through the cut; music
    ducked under speech.
  - Every step is a library export, and `renderFootageFilm(film, options)` builds a film without `marketing.json`.
- `videos` may be empty when `footage` has a film; ids are unique across both, and `social.posts` may name either.

## 0.2.0

- **Breaking (#446):** the `pl` dictionary is gone, with `MARKETING_LOCALES` and `MarketingLocale`. `brand.locale` takes
  any BCP 47 tag; the copy is English unless `brand.messages` (every key optional, `MarketingMessageOverrides`)
  translates it. `getMarketingMessages(overrides?)` applies such overrides; the loaded config carries
  `brand.messages` instead of `brand.language`.

## 0.1.12

- `shots` frames one row of a card that is shorter than its crop (#371):
  - `crop.fill: true`: a target shorter than its frame is stretched to the frame's bottom edge for the capture and
    its content centred vertically, so no page background or next card shows below it. Refused (gate `crop`) when
    the target still ends above the frame's bottom edge; excludes `crop.top`.
  - Step `flatten`: removes the top border and top margin of every match, e.g. the line above the first row a print
    state still shows; fails when nothing matches.

## 0.1.11

- `shots` entries take a print state (#333):
  - `hide`: CSS selectors hidden in that entry's files only, on top of `app.hideSelectors`. New gate `hide`: the file
    is refused when one of them still shows a rendered element inside the frame, or the browser cannot parse it.
  - `crop.top`: a second locator whose top edge starts the frame (e.g. a row inside a card); the width stays
    `crop.target`'s. Refused (gate `crop`) when it matches nothing or several, or lies outside the target.
  - Step `open`: opens every matching `<details>`; fails on a match that is not a `<details>` or did not stay open.
  - Step `hide` with `keepLast`: hides every match but the last N, e.g. the early columns of a sideways chart; fails
    when that would hide nothing.
- `SCREENSHOT_GATES` gains `hide` (between `crop` and `size`).

## 0.1.10

- Every command crashed on start-up when npm resolved satori to 0.35.2 or 0.36.0 (the case through `npx`, which has
  no lockfile): those releases end the process as soon as they are imported. satori is now pinned to `0.35.1`, and
  the CLI loads it only for `og`, so `shots`, `record`, `voice` and the other commands no longer load it at all
  (#254). An app that worked around it with `-p satori@0.35.1` can drop the extra package.
- `shots` signs in itself: a top-level `signIn` block (`path`, `steps`, `expect`, optional `prepare`) and
  `signedIn: true` on an entry. The sign-in runs once per run, its session stays in memory; a failed sign-in refuses
  every signed-in file (gate `sign-in`) and the others still run.
- `signIn.prepare`: the app's command that creates and seeds the account and prints a JSON object as its last line;
  `{data:key}` reads it in `expect`, `path` and step values, so the phrase gate checks a value of the seeded account.
  `{env:NAME}` reads the environment (a password). Nothing the kit resolves is printed.
- Entries take `steps` (`click`, `fill`, `check`, `press`) done before the gates read the page (gate `steps`).
- `crop: { target, aspect: "W:H", padding }` frames one element at a fixed aspect ratio, from the whole page (no
  sticky header over it), and checks the file's dimensions (gate `crop`).
- New gate `duplicate`: a file with the same bytes as an earlier file of the run is refused and deleted. The one
  change for a 0.1.9 config: a light and dark pair of a page that ignores the scheme keeps only its first file.
- `getLocator` moved to `src/record/locator.ts` (still exported from the actions module).

## 0.1.9

- `beats[].screenGuard`: a sentence's own phrases, checked while that sentence is on screen (at a `checkScreen` inside
  it, or when it ends), so each number is proven on screen when the voiceover says it. The video's `screenGuard` is
  still checked at every `checkScreen` and may be left out, with the `checkScreen`, when the sentences carry every
  phrase. A 0.1.8 `marketing.json` works as it is.
- README: `record <video> --placeholder` (0.1.8) is the rehearsal before paying; a script that recorded fake
  voiceovers into a second cache with a copy of `marketing.json` can go.
- `fill` replaces a value already in the input: the old value is selected and deleted on screen, then the new one is
  typed (over a prefilled `45`, `fill … "50"` records `50`, not `4550`). An empty input records as before; `"clear":
  false` keeps the old behaviour; an input the app refills makes the action fail with its name.
- New `press` action and `Director.press(key, { times, perKey })`: any key (`Backspace`, `Enter`, `ControlOrMeta+A`)
  one or more times. A hand-written `Director` needs the new method.

## 0.1.8

- Described in the GitHub Release `marketing-kit@0.1.8`.
