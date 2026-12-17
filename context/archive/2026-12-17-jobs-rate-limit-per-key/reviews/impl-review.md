# Implementation review: jobs-rate-limit-per-key

Verdict: approved (auto).

## Checked
- Scope as in `change.md`: jobs (options, enqueue, claim, migration 0012, docs) and crawler (queue mapping, handler,
  docs); mailing untouched.
- `claimJobs` keeps its signature; the worker, `tick` and `runDueJobs` paths are unchanged. A paused queue claims
  nothing, paced or not; an unpaced queue still never opens a transaction.
- `claimPaced` locks the key's gate with `SKIP LOCKED` and recomputes gap and cap under the lock, so the open-key query
  is only a pre-filter; a key whose budget is spent never reaches `claimDue`, so keys behind it are not starved.
- `claimDue` and the open-key query share one due predicate (`isDue`), pending and expired-lease jobs alike.
- The cap log is pruned to the window of the key being claimed and counted after the prune; the gap is written only
  when a job was claimed, as before.
- Migration: forward-only, rollback written; `rate_key` has a default, so existing rows and inserts that omit it work.
- Version 0.1.22 keeps the dependents' `^0.1.21` ranges valid; typecheck over the whole tree is clean (no other code
  builds a `Job` literal or narrowed the old `rateLimit` union).

## Notes
- The open-key query groups every due job of a keyed queue; fine for the expected sizes (mailboxes, hosts). A queue
  with a very large keyed backlog would want an index on `(queue, rate_key, run_at)`; not added now (no consumer).
- PGlite runs claims one after another, so `SKIP LOCKED` between workers is Postgres behaviour, as the README says.
