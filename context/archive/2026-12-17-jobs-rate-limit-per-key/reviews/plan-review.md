# Plan review: jobs-rate-limit-per-key

Verdict: approved with notes (auto).

## Checked
- Scope matches `change.md` and #1814; mailing untouched (parallel work in #1795 / PR 1807).
- Backward compatibility: both existing `rateLimit` shapes stay valid inputs; `claimJobs` keeps its signature, so the
  worker, `tick` and `runDueJobs` need no change.
- Concurrency: the gate row is locked per key with `SKIP LOCKED` inside the claim's transaction; the budget is
  recomputed under the lock, so two workers cannot spend the same key's budget, and a key another worker holds is
  skipped rather than waited on.
- Migration is forward-only with a rollback note; dropping the old pacing columns loses at most one window of state.

## Notes for implement
- The candidate-key query must not starve keys: filter out keys without budget in SQL before the `LIMIT`, ordered by
  the oldest due job.
- An expired-lease running job is claimable too; the key filter must apply to both branches of `claimDue`.
- Prune `rate_claims` for the key being claimed (rows at or before `now - perSeconds`), so the log stays at most `max`
  rows per key; a queue whose cap is removed leaves rows behind: prune by queue in maintenance is not needed (rows are
  tiny), note it in the README.
- Crawler overview still names `crawler.hourly_limit` in a comment: update the comment, keep the code in the union.
