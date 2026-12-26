# Plan review: deploy-health-check-intervals-2073

## Findings
- F1 (Warning) Failure feedback gets slower: a worker that never becomes healthy failed `up --wait` after about 40 s,
  now after about 120 s. Decision: accept (D1); the deploy still fails, and the CPU saving is the point of the issue.
  Name it in the CHANGELOG.
- F2 (Warning) Docker Engine older than 25 ignores `start_interval`: the first probe waits 30 s. Decision: the README
  names the version and the effect; no runtime check.
- F3 (Suggestion) The Dockerfile change reaches an existing app only through its own Dockerfile; the CHANGELOG lists
  the three places to copy (worker, Postgres, Dockerfile `HEALTHCHECK`).
- F4 (Checked) The PID 1 fallback check of an older jobs gets the same timings, so both forms behave alike.

## Verdict
Approved with F1-F3.
