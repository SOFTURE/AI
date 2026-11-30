---
change_id: marketing-kit-shared-normalized-clips
title: "marketing-kit: normalized clips shared across films (prepareFootage normalizeCacheDir)"
status: archived
roadmap_item: null
branch: claude/project-thread-s8sybi
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
`prepareFootage` reuses a clip normalized by an earlier film: with `normalizeCacheDir` the normalized clip is
stored once, keyed by the source's SHA-256 and the settings that change the picture, and a later film with the same
clip takes it from there without running ffmpeg. An adopting app rebuilt a film from the same 14 phone clips and
spent about 40 minutes normalizing them a second time, because the normalized clips live only in each film's build
folder.

## Context
marketing-kit 0.45.1: `runPrepareFootage` writes `<buildDir>/clips/<clip id>.mp4` and a stamp (version, source path,
size, mtime, trim, fit, frame); a clip is normalized again when the file or the stamp is missing or differs. Nothing is
shared between build folders. The paid cache (`cache.ts`) already keys by `hashFile` (SHA-256).

## Scope
- `FootageRunOptions.normalizeCacheDir?: string | ((clip) => string)`, picked by `prepareFootage`.
- `normalize-cache.ts`: `getNormalizedCacheKey` (format version, SHA-256, trim, fit, frame), `getNormalizedCachePath`,
  `restoreNormalizedClip` (hard link, copy across file systems), `storeNormalizedClip` (temporary name, rename).
- `PreparedClip.normalizeCache?: { key, outcome: "hit" | "stored" }`, a `log` line per hit.
- Tests (unit and ffmpeg), README, CHANGELOG, a patch release (`0.45.2`).
- Out of scope: pruning the folder (the app owns its lifetime, tied to its clips).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the adopting app measured the cost (40 minutes of normalize on a rebuild) and the fix is the cache
  the stamp already implies.
- Archived 2026-11-30: shared normalized clips ship in marketing-kit 0.45.2 with tests, README and CHANGELOG.

## Done
`prepareFootage` takes `normalizeCacheDir`; a clip normalized once is restored (hard link or copy) into a later
film's build with no ffmpeg run, and `PreparedClip.normalizeCache` says `hit` or `stored`. Unit tests (key parts,
link and copy, failures leave no partial entry) and ffmpeg tests (store then hit, trim change, folder per clip,
off by default). marketing-kit 0.45.2.
