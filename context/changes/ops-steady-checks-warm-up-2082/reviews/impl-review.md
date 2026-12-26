# Implementation review: ops-steady-checks-warm-up-2082

## Findings
- F1 (Fixed during implement) `AbortSignal.timeout` throws `ERR_OUT_OF_RANGE` on a fractional delay; the time left
  from `performance.now()` is always fractional, so every readiness poll failed and the gate waited out its whole
  limit. Caught by the warm-up tests against a real server; `timeoutSignal` rounds up.
- F2 (Checked) Plan review F2: ready wait, each request, `openPlan` and `close` are bounded; `finally` ends the
  warm-up; tests cover a server that never answers, a request that never answers, the total limit and a failing
  `openPlan` / `close`. Plan review F3: the `starting` answer has `cache-control: no-store` (tested).
- F3 (Checked) Workers safety: `warm-up.ts` and `health-state.ts` import nothing from `node:`; `./server` stays in
  `softure.workers`.
- F4 (Checked) `NamedHealthCheck.steady` is optional, so callers that build checks for `runHealthChecks` compile as
  before; `HealthStatus` unchanged (D6).
- F5 (Suggestion, not done) A per-module default for `steady` in `defineModule` would spare the app the list; it
  needs a core change and a decision per module, so it stays out of this patch.

## Gates
- ops + repository tests green (deploy-workflows after installing `openssh-client` in the container); `npm run
  typecheck`, ESLint on modules/ops, `npm run lint:language`, `npm run build` green.

## Verdict
Approved.
