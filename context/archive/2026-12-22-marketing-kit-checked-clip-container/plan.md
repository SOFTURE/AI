# Plan: marketing-kit-checked-clip-container

## Approach
One phase, tests first: `src/footage/checked-download.ts` (`checkDownloadedClip`), called by `prepareFootage` after
`downloadClip`; the https-to-http redirect refusal in `download.ts`.

## Phases
### Phase 1: checked clip container
- Tests first:
  - `checked-download.test.ts` (ffmpeg): a DASH manifest, an ffconcat list and an HLS playlist saved as `.mp4` are
    `input` failures and leave no file; a real MP4 comes out as `mov` with its creation time; a WebM as `matroska`;
  - `pipeline.test.ts` (ffmpeg): a URL clip whose body is a manifest naming a local file fails as `input`;
    `getDownloadPath` gives the new name;
  - `download.test.ts`: a redirect from https to http is refused before the second request.
- Code, README, CHANGELOG, version 0.77.2.
- Done when: footage download, paid, pipeline and checked-download tests, typecheck and lint pass.

## Progress
- [x] Phase 1: checked clip container (d7f3981a3; checked-download, download, pipeline, paid, recording tests with ffmpeg, typecheck and lint green locally)
