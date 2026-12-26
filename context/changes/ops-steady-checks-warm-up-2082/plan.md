# Plan: ops-steady-checks-warm-up-2082

## Approach
- `src/server/health-state.ts`: process state on `globalThis` (`Symbol.for("@softure-ai/ops/health-state")`):
  `hasPassed`, `markPassed`, warm-up counter, `isWarmingUp`, `resetHealthState` (tests).
- `options.ts`: `steady: string[]` (default `[]`), each a check name, not `database`.
- `health.ts`: `NamedHealthCheck.steady` (boolean); `collectHealthChecks` marks the listed checks and throws on a name
  that is no check.
- `health-response.ts`: `isWarmingUp()` → `503 {"status":"starting"}`, no database. Otherwise run the checks without
  the steady ones once the process has passed; a report that ran every check and is ok marks the process passed.
- `src/server/warm-up.ts`: `runWarmUp({ baseUrl, openPlan, logger, readyPath, requestTimeoutMs, totalTimeoutMs })`,
  `isWarmingUp()`, types `WarmUpPlan`, `WarmUpRequest`, `WarmUpSummary`, `OpsLogger`.
- README (ops: steady checks, start gate with an `instrumentation.ts` recipe; deploy: `--start-period` over the
  warm-up limit), CHANGELOG 0.2.8, version 0.2.8 (package.json, module manifest).

## Decisions (auto)
- D1 Option on `ops()` naming whole checks (research option A), not a per-module flag.
- D2 "Passed" means one report with every check run and every one ok; it is not undone by a later failure (the steady
  checks prove tables that cannot change in a running process). With `detail: "checks"` the skipped checks are left
  out of the answer rather than reported as ok.
- D3 Warm-up state counts running warm-ups, so two runs cannot clear each other's flag.
- D4 Readiness: the first HTTP answer of `readyPath` (default `/api/health`, which answers 503 "starting" at no cost)
  within the total limit; no `node:net`, so `./server` stays Workers-safe.
- D5 A request counts as warmed when its status is in `expect` (default: 200-399), with `redirect: "manual"` and the
  body read to the end (a streamed page renders while it is read). Timeout per request = min(requestTimeoutMs, time
  left). Requests that cannot start before the total limit count as skipped.
- D6 `HealthStatus` is not widened: the "starting" body is only in the answer (`HealthAnswerStatus` type), so
  `alertFromHealthReport` is untouched.
- D7 Defaults: `requestTimeoutMs` 15 000, `totalTimeoutMs` 60 000, ready poll 250 ms.
- D8 Patch 0.2.8 (dependents use `^0.2.0`); the deploy README change rides deploy's next release.

## Phase 1 (red tests first)
- `tests/health-response.test.ts`: steady checks run until the first 200, then skipped; a failed first run keeps them;
  unlisted checks and database run on every probe; detail lists only the run ones; 503 "starting" while warming
  without opening the database.
- `tests/health.test.ts`: `steady` marks checks; unknown name throws; options refuse `database`.
- `tests/warm-up.test.ts` (real `node:http` server): waits for the server, requests sequentially with manual
  redirects and headers, counts warmed/failed/skipped, closes the plan, never rejects (openPlan throws, server never
  up), flag true during the run and false after, one log line.
- Implement, README, CHANGELOG, version.
- Done when: ops suite, typecheck, lint (incl. language gate), ops build green.

## Risks and rollback
- An app that lists a check that can change at run time would miss its failure after the first pass: README says to
  list only checks that prove tables or config. Rollback: remove `steady` from the config, or revert the PR.

## Progress
- [x] Phase 1: red first (15 of 31 health tests failed on the old code; the warm-up tests caught the fractional
  `AbortSignal.timeout` delay, impl-review F1), then green. ops + repository tests 1,198 passed; typecheck, ESLint,
  language gate and the full build green. Version 0.2.8 in this change.
