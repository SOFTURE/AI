---
change_id: observability-stack-edge-cases
title: "observability: stacks that are not strings or carry a cut message are logged safely"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Fifth review round of issue #1876, two small findings before 0.8.20 ships. An error whose `stack` is `null` made the
console writer throw. A message cut after V8 formatted the stack still matches the header, and the rest of the old
message follows it as plain lines. Only frame lines may follow the header, and a non-string stack is no stack.

## Notes
- Framing skipped: the review names the defects, the places and the expected outcome.

## Decisions (auto)
- `describeError` records `exception.stacktrace` only for a string stack; `readAppFrames` returns no frames for a
  non-string stack or when any line after the header is not a frame.
- The console writer keeps the header path only when every following line is a frame; otherwise the stack is printed
  as one escaped line.
- Rides 0.8.20 (merged, not released): CHANGELOG under `## 0.8.20`, no bump.
