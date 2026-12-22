---
change_id: observability-stack-header-escape
title: "observability: the printed stack escapes line breaks in its header"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Third review round of issue #1876. In `full` mode a `warn` or `error` call prints the error's stack after the log
line, and the stack's first line repeats `name: message` with the message's line breaks, so a message could still
print a line that looks like another log line. The header must be escaped like the message is.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.

## Decisions (auto)
- Everything before the first frame line (`\n<spaces>at `) counts as the header and has CR/LF escaped; the frames are
  printed unchanged. A stack without frame lines is escaped whole.
- Released as patch 0.8.20 (a dependent asks `^0.8.2`); the review thread dispatches the release.
