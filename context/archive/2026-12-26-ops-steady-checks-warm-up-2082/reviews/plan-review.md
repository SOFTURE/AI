# Plan review: ops-steady-checks-warm-up-2082

## Findings
- F1 (Warning) `steady` state is per process and per isolate: on Workers each new isolate runs every check once. That
  is the intended "first 200 of a process"; README states it.
- F2 (Warning) A warm-up that hangs would hold health at 503: the total limit bounds every step (ready wait, each
  request, `openPlan` and `close` raced against the time left), and `finally` clears the flag. Test it.
- F3 (Suggestion) The `starting` answer must keep `cache-control: no-store` like the others.
- F4 (Checked) Shared single flight: the steady filter is decided inside the shared run, so concurrent probes agree.
- F5 (Checked) Language gate: all new text English; no message dictionary change.

## Verdict
Approved with F1-F3.
