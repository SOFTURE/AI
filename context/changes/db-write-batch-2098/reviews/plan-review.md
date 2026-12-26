# Plan review: db-write-batch-2098

Verdict: approved (auto).

- Covers every ask of #2098: the helper (1), batching and the fixed statement count (2), `where` (3), tests on PGlite
  and Postgres with per-row equality and counts (4), README beside `readBatch` (5). Out-of-scope items stay out.
- Type casts come from `getSQLType()`; the serial mapping and the json raw-value rule close the two places where the
  driver value or the declared type would differ from what a recordset column needs.
- The unaliased target keeps `where` written with ordinary drizzle columns; the issue's `t.` alias would not resolve
  them. Recorded in the README example.
- Duplicate keys refused (D3): otherwise the result depends on the planner.
- Risk accepted: batches outside a transaction are not atomic; documented (D2).
