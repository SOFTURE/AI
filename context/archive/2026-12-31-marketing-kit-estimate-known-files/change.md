---
change_id: marketing-kit-estimate-known-files
title: "marketing-kit: an estimate takes what the caller already knows of a clip's file"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-estimate-known-files
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
`estimateFootageFilm` neither probes nor reads a clip whose length and SHA-256 the caller already stores, so the
estimate of a long film takes the time of its cache lookups instead of one ffprobe run and one full read per clip.

## Context
- Measured in an adopting app's production (2026-12-24 to 2026-12-30, nine estimates): 13 to 25 clips cost 13 to 26 s
  in `estimateFootageFilm`. Films without a talking clip (no hash) still cost 0.8 to 1.5 s a clip: one ffprobe
  process each on a busy two-processor server. A talking clip adds one read of its whole file for the hash.
- The app probes every clip at upload with `probeFile` and stores the file's SHA-256, so both facts exist before the
  estimate runs.

## Constraints
- The estimate's numbers stay exactly the same: a confirmation rests on them.
- Without the new option nothing changes. A known fact that cannot be used (no length, not a SHA-256) is ignored and
  the clip is probed or hashed as before.
- Patch release (0.84.3): one optional field, no behaviour change without it; `@softure-ai/deploy`'s range accepts it.

## Notes
- `frame` skipped: the cost is measured and the cause read from the code (research.md).

## Roadmap handoff
- **Status:** done
- **Done:** marketing-kit 0.84.3: `estimateFootageFilm` takes `knownFiles` (a clip's stored length and SHA-256) and
  then neither probes nor reads the clip; `getClipCacheKeyFromHash`.
