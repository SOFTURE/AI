# Implementation review: core-content-hash-state-cache

Verdict: approve.

- Acceptance of #2046, test by test: one hash for equal content built apart and any key order; `1`, `"1"`, `true`,
  `null`, `undefined`, `NaN`, `-0`, `0` and more never collide; unsupported values throw (`tests/content-hash-2046`).
  Cache: a part in flight is shared (also while the store read is pending), a rejection is dropped, a stored part
  (a stored `null` too) is not computed, LRU of states and of parts, and the work guard: a sequence of readers costs
  each part once (`tests/state-cache-2046`).
- One canonical form: `content-key.ts`, used by `memoizeByContent` (same keys, same messages, its tests unchanged)
  and `contentHash`.
- Found in review and fixed in the phase: a request asking for more parts than `maxResultsPerState` read its own
  promises back from the state after eviction; `startParts` now returns them (test "more parts than a state keeps").
- Root entry stays free of Node imports (`tests/repo/workers-entries` green); the global slot follows
  `next/registry.ts` (`Symbol.for`).
- Store failures go to `onStoreError` (default `console.error`), never silently dropped, never failing a request.
- The address `{ key, owner?, day? }` covers what #2047's database store asked for.
- Gates: typecheck, ESLint, language gate, core build, core + mailing + privacy + repository tests green.
