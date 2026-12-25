---
change_id: core-content-hash-state-cache
title: "core: contentHash and a keyed state cache with named parts and a second-level store (issue #2046)"
status: archived
roadmap_item: null
issue: 2046
branch: claude/project-thread-82d8a1
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`@softure-ai/core` exports `contentHash(value)`, the SHA-256 of the canonical form `memoizeByContent` already builds,
and `createStateCache({ maxStates, maxResultsPerState, store? })`, a result cache addressed by a key the app builds,
whose states hold named parts computed on demand, shared while in flight, evicted least recently used, with an
optional second-level store installed once per process on `globalThis`. Closes #2046.

## Context
- Issue #2046 (`enhancement`, `pkg: core`): an adopting app copied the canonical form into its own `contentHash` and
  built a part cache on it, because `memoizeByContent` returns no key, keeps one entry per call and has no second level.
  Measured there: the heaviest page 4.7 s to 0.15 s on an unchanged state, a repeated tool call 10-25 s to 5-8 ms.
- #2047 (another thread, `@softure-ai/jobs`) plugs a database store into the store seam; it asked that the store see
  an owner (and a day for pruning) on every call.
- #2048 (another thread) also changes `@softure-ai/core`: the second of the two to merge releases core.

## Constraints
- One canonical form in the package, used by both `memoizeByContent` and `contentHash`; `memoizeByContent` behaves
  exactly as before (same keys, same error messages).
- The root entry stays free of Node imports: client components import `@softure-ai/core` (auth, mcp-access UI) and it
  is declared Workers-safe.
- `contentHash` equals `createHash("sha256").update(canonical).digest("hex")` of the reference, so an app that switches
  keeps the names already in its tables.
- Patch release (0.2.x): 28 packages depend on core with `^0.2.x` ranges, which a 0.3.0 would break.

## Notes
- `frame` skipped: the issue states the problem, the measurement, the API and the tests.

## Roadmap handoff
- **Status:** done
- **Done:** core exports `contentHash` and `createStateCache` (named parts, in-flight sharing, LRU, second-level store on `globalThis`), issue #2046.
