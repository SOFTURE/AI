---
change_id: marketing-kit-estimate-local-clips
title: "marketing-kit: the estimate reads only local clip files"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`estimateFootageFilm` (and `estimateSpeechRanges` through it) probes a URL clip that is not downloaded yet at its
URL, so ffprobe reads it with none of the checks the download path has (public hosts, time limit, size cap, the
container check). The estimate should read only local files: the clip itself, or a URL clip's checked copy. Part of
the package review in #1876.

## Context
- `estimateFootageFilm` (`src/footage/paid.ts`) maps each clip to `findLocalSource(clip, buildDir) ?? clip.source`
  and passes the map to `probeFootage`, which runs ffprobe on every entry.
- `prepareFootage` (`src/footage/pipeline.ts`) downloads a URL clip with `downloadClip` and checks it with
  `checkDownloadedClip` into `getDownloadPath(url, <buildDir>/sources)`, the path `findLocalSource` reads.

## Scope
- A URL clip without its checked copy fails the estimate with an `input`-style error that names the clip and says
  it is not downloaded yet, before anything is probed; no ffprobe output and no request reach the URL.
- TSDoc of `estimateFootageFilm` and `estimateSpeechRanges`, README, CHANGELOG, patch version 0.77.3.

## Decisions (auto)
- The estimate does not download: it stays a read of local files with no network and no provider, as its contract
  says ("before anything runs"). A film with URL clips runs `prepareFootage` (or a run) first; the copy it leaves is
  what the estimate and the later run read.
- Local `clip.source` paths stay as they are: the README already says they are the caller's and must be trusted.

## Notes
- research skipped: the download and probe paths were researched for the earlier #1876 changes this round builds on.
- frame skipped: the finding names the gap and its fix.
