# Plan review: db-pool-keeps-connections

Verdict: approved (auto).

- Defaults: the settings object leaves out what the caller left out, so `new pg.Pool` sees the same keys as today
  for every existing caller; the first test pins that exactly.
- `min` on an older pg is ignored by pg-pool (an unknown option), so the peer range stays; the README says which
  version honours it.
- Finding (fixed in the plan): the check must run before the driver import, or a wrong option on a machine without
  `pg` reports the missing driver instead.
- `withRequestDatabase` keeps `max: 1` and closes its pool per request: keeping connections there would be wrong, and
  the plan does not touch it.
- Guard is a count of open clients, not a duration; the 400 ms wait against a 50 ms idle time leaves eight times the
  margin, and the kept client is proven usable by a query after it.
