---
change_id: files-archive-tier
title: "files: an archive storage beside the main one, with checked moves both ways"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: files-archive-tier
created: 2026-12-14
updated: 2026-12-14
---

## Intent

An adopting app keeps media on a local volume that fills up: files it keeps for later (kept recordings, delivered
renders) sit next to the files in use. `files({ archive })` takes a second storage driver (an S3 bucket),
`archiveFile` moves a file there and `restoreFile` brings it back, each through a copy checked against the file's
size and SHA-256 before the row's new `tier` switches and the old copy goes. Reads, links, the owner's view, deletes,
the prune and the privacy deletion follow the tier.

## Context

- The package has one driver per app (`storage`); `createS3Storage` already talks to R2, MinIO and AWS.
- The adopting app's workers read files by path on the local disk (ffmpeg), so a file must be whole on the disk to
  be worked on: the move copies the whole file, no ranged reads from the archive for workers.
- Owner's standing order in the adopting project: common needs go to `@softure-ai/*`, not a local workaround.

## Constraints

- No change without `archive`: both functions answer `files.archive_not_configured`.
- A wrong bucket or key never loses bytes: the old copy is deleted only after the new one answered size and
  SHA-256 and the row switched.
- No test talks to a real bucket: the in-memory driver stands in for the archive.

## Notes

- frame skipped: the outcome is fixed by the adopting app's roadmap item (kept files to a bucket, back on reuse).

## Done

- `@softure-ai/files` 0.14.0: `files({ archive })`, `archiveFile`, `restoreFile`, `StoredFile.tier`, migration 0003
  (`tier`), `files.archive_not_configured` / `files.archive_failed`, `getTierStorage`; reads, links, deletes, the
  prune and the privacy deletion follow the tier. README §3.1, CHANGELOG.

- Archived 2026-12-14: ships in `@softure-ai/files` 0.14.0.
