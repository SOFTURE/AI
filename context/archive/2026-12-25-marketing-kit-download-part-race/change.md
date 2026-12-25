---
change_id: marketing-kit-download-part-race
title: "marketing-kit: a refused download leaves no .part file behind (issue #2061)"
status: archived
roadmap_item: null
issue: 2061
branch: claude/project-thread-82d8a1
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`downloadClip` that refuses a body over its byte cap (or fails mid-stream) removes its `.part` file only after the
file stream has closed, so no `.part` file is left behind. The master test that failed on that (`download.test.ts`,
"stops a streamed body at the cap") stops failing. Closes #2061.

## Context
- `ci` on master commit 8196617 (run 51845813449, unit and repository tests 4/4) failed on
  `tools/marketing-kit/src/footage/download.test.ts`: `expected [ 'clip.mp4.part' ] to deeply equal []`.
- Issue #2061 (`bug`, `pkg: marketing-kit`).

## Constraints
- No change to what `downloadClip` returns; a patch release (0.83.1).

## Notes
- `frame` skipped: the cause is measured (research) and the fix is one wait.

## Roadmap handoff
- **Status:** done
- **Done:** marketing-kit 0.83.1: a refused or failed `downloadClip` leaves no `.part` file (issue #2061).
