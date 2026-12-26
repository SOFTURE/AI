# Plan review: db-join-turn-reads-2093

Verdict: approved (auto).

- Scope matches `change.md`: off by default, patch release, no new package, no reader rewritten.
- Equality is the risk; the plan tests it on a real Postgres across a type matrix, both row modes and drizzle.
- Transactions and dedicated clients stay untouched (D2: only `pool.query` is wrapped), which also keeps it apart from
  #2088's per-client serialisation.
- D4 keeps writes out: only `select` texts, no locking clause, no `into`, no `with`.
