---
change_id: observability-page-timings-body-cap
title: "observability: the page timings route stops reading a body at 16 KB"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ws5i80
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Part of the package review in issue #1876 (second of three observability changes). `createPageTimingsRoute` promises
413 for a body over 16 KB, but it trusted `content-length` and otherwise read the whole body before measuring it: a
chunked body, or one whose length header is not a number, was buffered in full. The route must stop reading at the cap.

## Context
- `readBody` in `src/next/page-timings-route.ts`: `Number(content-length ?? "0")` and then `request.text()`.

## Notes
- Framing skipped: the review names the defect, the place and the expected outcome.

## Decisions (auto)
- The body is read from `request.body` chunk by chunk; once the running size passes `MAX_PAGE_TIMINGS_BODY_BYTES` the
  reader is cancelled and the route answers 413. A declared length is still a fast refusal when it is a finite number
  over the cap; a header that is not a number counts as unknown.
- Released as a patch with the other two #1876 observability changes.
