# Plan: speech-input-formats

## Approach
One phase, tests first: the fake runner shows the whitelist options before `-i`; real ffmpeg shows a WAV still decodes
and an input outside the list fails as unsupported.

## Phases
### Phase 1: input whitelists
- Tests first (`ffmpeg.test.ts`): the decode arguments carry `-protocol_whitelist file` and `-format_whitelist` before
  `-i`; with ffmpeg: a WAV upload decodes, an upload in a format outside the list is `speech.unsupported_format`.
- `ffmpeg.ts`: `INPUT_WHITELIST_ARGS` in the decode call; README line; CHANGELOG 0.2.1.
- Done when: the speech tests, typecheck and lint pass.

## Progress
- [x] Phase 1: input whitelists (9bda26a; tests first, red on the two new cases; speech 64 tests, typecheck, eslint and the language gate green; mp4, m4a, webm, ogg, mp3, flac, 3gp, aiff, wma, caf, aac and mkv decode through the whitelist)
