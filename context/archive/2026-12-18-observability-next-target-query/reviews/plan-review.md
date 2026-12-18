# Plan review: observability-next-target-query

Verdict: approve.

- Covers every point of #1833's "Expected", including the exact test it asks for.
- D1 widens the fix to apps that turn the copy off; the guard (server span and a `?` in `http.target`) keeps
  Node.js apps unaffected, and the existing "is off" tests still pin that no stable names are added.
- Evidence is agent-runnable (in-memory exporter, OTLP stand-in receiver); no manual check.
- Scope stays in `foundation/observability`.
