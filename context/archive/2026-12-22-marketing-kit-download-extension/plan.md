# Plan: marketing-kit-download-extension

## Approach
One phase, tests first.

## Phases
### Phase 1: fixed download extension
- Tests first: `getDownloadPath` keeps `.mov`/`.webm` (any case), turns `.m3u8`, `.m3u`, `.txt` and none into
  `.mp4` (`paid.test.ts`); with ffmpeg, `prepareFootage` on a URL ending `.m3u8` whose body is a playlist naming a
  local segment fails the probe instead of reading the segment (`pipeline.test.ts`).
- Code: `getDownloadPath`. README, CHANGELOG 0.76.3, version.
- Done when: paid, pipeline and download tests, typecheck and lint pass.

## Progress
- [x] Phase 1: fixed download extension (0478419; paid, pipeline with ffmpeg and download tests, typecheck and lint green locally)
