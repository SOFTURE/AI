---
change_id: testing-bench-budgets
verdict: approved
---

# Implementation review

Checked the diff against plan.md and change.md.

- Plan coverage: every phase delivered. The benchmarked server uses #2050's API as merged (PR #2055):
  `STATEMENT_COUNTER_PRELOAD`, `readProcessStatements` read before and after each request, no second counter.
- Drift: `BenchSection` gained `labels` (section and scenario names) so `--only` picks sections without starting the
  server for in-process ones; `restore` may be synchronous. Both recorded here, neither widens scope.
- Tests: counts and exit codes asserted exactly; no test asserts a duration. Server tests run the real preload against
  PGlite on the wire protocol (`tests/wire-database.ts`, shared with #2050's test). The preload-less start fails and
  leaves the port free; the port is free after `stop()` and after a run.
- Finding (fixed): `startBenchServer` set `HOSTNAME` after the app's `env`, so an app could not bind elsewhere; the
  default now comes first.
- Security: `assertLocalPostgres` runs before anything else; no message prints the database URL.
- Gates: `npm run typecheck` 0, `npm run lint` 0 (language gate included), `vitest run foundation/testing tests/repo`
  1606 passed, 173 skipped (browser tests without Chromium), `npm run build` 0.

Verdict: approved.
