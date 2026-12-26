# Plan review: db-serialized-client-queries-2088

Verdict: approved (auto).

- Scope matches `change.md` and every ask of the issue: pool-wide serialization on `acquire`, an export for clients an
  app takes itself, a warning watcher and an overlap probe.
- Wire behaviour unchanged: the same statements in the same order; the pool's own parallelism is untouched because
  only one client's calls are ordered.
- Research confirms the `.then` of a settled query finds the pg client ready, so queued calls never overlap.
- D1 keeps the package off clients it does not own; D3 avoids a version conflict with #2093.
