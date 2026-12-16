# Plan review: drafts-module

Verdict: **approved** (auto).

- Scope matches issue #1800 point by point: draft fields and statuses, generate/revise through llm with an optional
  output schema, manual edit as a version, supersede, approve -> job -> sent/failed, scheduled send, working-day
  reminders per time zone, inbox UI with counters, draft view, counts hook.
- Invariants in the database: one pending draft per `(kind, subject_id)` (partial unique index), version numbers per
  draft (primary key), status/timestamp pairs (CHECKs).
- Risk noted: external send inside a database transaction would hold a lock across a network call; the plan sends
  outside the transaction and records the outcome conditionally (`WHERE status = 'approved'`).
- Tests cover the "Done when" list of the issue, including a DST change (Europe/Warsaw, last Sunday of October).
