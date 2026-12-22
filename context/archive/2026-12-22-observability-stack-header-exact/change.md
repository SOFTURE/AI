---
change_id: observability-stack-header-exact
title: "observability: the printed stack's header is matched exactly before it is escaped"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Fourth review round of issue #1876. The previous change took everything before the first frame-looking line as the
stack's header, but a message can itself hold a line that looks like a frame, so a line after it still reached the
console unescaped. The header must be the exact `name: message` prefix. Folded in: attribute keys on the console
line escape line breaks.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.
- Not taken here: the review's note on how the request-db-time processor keys open requests; it is a separate concern
  for that processor, reported back to the review thread.

## Decisions (auto)
- Header = `exception.type: exception.message` (or the type alone for an empty message), as `readAppFrames` in
  errors.ts matches it. A stack that starts with it gets the header escaped; a stack of frame lines only (label mode)
  prints as is; any other stack is escaped whole, one line.
- Rides 0.8.20, which is merged but not released yet: the CHANGELOG entry goes under `## 0.8.20`, no new bump.
