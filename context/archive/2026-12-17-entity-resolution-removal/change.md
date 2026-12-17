---
change_id: entity-resolution-removal
title: "Remove the unpublished entity-resolution package (#1799 not planned)"
status: archived
roadmap_item: null
branch: claude/project-thread-lzso6y
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
`@softure-ai/entity-resolution` leaves this repository. The owner revised the package split: merging records from
several sources is needed by one adopting app only, so it lives in that app, not in a shared package. The package
was merged (#1803) but never published to npm, so nothing outside this repository depends on it.

## Notes
- research and frame skipped: the owner's decision fixes the scope; the only references outside the package are the
  root README module list and the lockfile (`git grep entity-resolution`).
- The archive of the original change (`context/archive/2026-12-16-entity-resolution-package/`) stays as history.

## Done
- `modules/entity-resolution/` removed, its README line and lockfile entries dropped. Issue #1799 is closed as not
  planned after the merge.
