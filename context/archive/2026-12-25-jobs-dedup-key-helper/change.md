---
change_id: jobs-dedup-key-helper
title: "jobs: buildDedupKey keeps a dedup key made of a list within 200 characters"
status: archived
roadmap_item: null
branch: claude/jobs-dedup-key-helper
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`@softure-ai/jobs/server` exports `buildDedupKey(prefix, parts)`: `<prefix>:<parts joined by ":">` while it fits in
200 characters (an existing short key keeps its value), `<prefix>:<sha256 of the parts as JSON>` once it would not.
`hashDedupValue(value)` gives one part that stands for a whole input. `enqueueJob` keeps refusing a raw key over 200
characters. Released as 0.1.24.

## Context
- Found in an adopting app: a build enqueued a join of many recordings with a key that glued every asset id; from the
  fourth id it passed 200 characters and `enqueueJob` threw `RangeError`, failing the whole build on every attempt.
  The app keys other list-shaped jobs (clips added to a reel) the same way.

## Constraints
- Short keys keep their exact value (a changed value would let a running job be enqueued twice).
- `enqueueJob`'s length check stays: an over-long raw key remains a loud bug.

## Notes
- `research` and `frame` skipped: one new pure function next to `enqueueJob`, the cause measured in the adopting app.
