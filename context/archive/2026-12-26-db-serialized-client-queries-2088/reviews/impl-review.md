# Implementation review: db-serialized-client-queries-2088

Verdict: approved (auto).

- The wrapper starts a queued call in the `.then` of the previous one; pg clears the active query and sets
  `readyForQuery` before resolving, so the queued call finds the client idle (proved by 0 overlaps on Postgres).
- An idle client is called in the same tick (unit test), so a single statement gains no latency; a rejection is
  returned to its caller and does not block the next call.
- Callback form, `config.callback` and submittables pass untouched, so `pool.query` and cursors behave as before.
- The prototype method is looked up per call, so a probe installed later still sees serialized calls; an own `query`
  set before wrapping is kept.
- `serializePoolQueries` marks the pool, so `createDatabase` then `createPostgresHandle` adds one listener only.
- The probe restores the exact descriptor and refuses a second watch on the same class.
- README section and CHANGELOG `## Unreleased`; the release goes with #2093 (D3).
