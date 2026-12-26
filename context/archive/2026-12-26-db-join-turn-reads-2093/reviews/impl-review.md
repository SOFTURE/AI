# Implementation review: db-join-turn-reads-2093

Verdict: approved (auto).

- Only `pool.query` in its promise form changes; `connect` and every other member are the pool's own, bound to it, so
  drizzle's `instanceof Pool` transaction path takes a real client and is never joined (tested).
- Equality: cells are `concat(column)` parsed by the caller's `getTypeParser(oid, "text")`; the envelope is read raw
  whatever parsers the pool has. The type matrix and drizzle's own timestamp/date/interval parsers match the read
  alone to the value and the row order, in both row modes, duplicate column names included.
- Safety of the text splice: only plain `select` texts; comments, `;`, dollar quotes, escape strings and unclosed
  quotes refuse joining; `$n` inside quoted literals and identifiers is left alone (unit tests).
- Failure path: each read reruns alone and gets its own rows or error; the refusal after two failed joins is counted
  before any caller resumes (a race found by the test and fixed).
- The joined text holds no literal; `onJoinFailure` defaults to a warning with the error message, never a value.
- The known-texts cache is a `WeakMap` per pool, bounded to 1,000 texts, least recently asked dropped first.
- README section and CHANGELOG `## Unreleased`; no version bump (D6).
