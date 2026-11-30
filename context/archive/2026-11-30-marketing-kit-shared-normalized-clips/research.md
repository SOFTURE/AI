# Research: marketing-kit-shared-normalized-clips

## How it works today
- `prepareFootage` (`tools/marketing-kit/src/footage/pipeline.ts`): downloads URL clips, probes all, then for each
  clip compares `<buildDir>/clips/<id>.json` with `getNormalizeStamp` (NORMALIZE_VERSION 2, resolved source path,
  size, mtime, trim, fit, frame) and runs `normalizeFootage` on the stale ones, stamp removed first and written after.
- The encoder (`NormalizeEncoder`) is deliberately not part of the stamp.
- `normalizeFootage` runs ffmpeg with `-y` on the output: it truncates an existing file in place, so an output that is
  a hard link would be written through. The new code removes the build clip before a normalize.
- `hashFile` (cache.ts) streams SHA-256; the paid cache already relies on it.

## Answers
- Key parts: NORMALIZE_VERSION, SHA-256, trim, fit, frame (width and height). The source path and mtime stay in the
  build's stamp only (the same bytes at another path are the same clip).
- Hard links keep one copy on disk when the build and the cache share a volume; `EXDEV`, `EPERM`, `ENOTSUP` fall
  back to a copy.
- Consumers: the adopting reel app is the only `prepareFootage` caller outside the CLI; the CLI keeps its behaviour
  (no option).

## Risks
- A stale entry: impossible by key (bytes and settings); a partial entry: avoided by temp name and rename.
- Disk: the app bounds the folder by its clips' lifetime.
