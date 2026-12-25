# Implementation review: db-read-batch

Verdict: approve.

- Every test #2049 asks for exists: decoders (timestamptz with microseconds, date, numeric, bigint, `mapWith`), `null`
  never decoded, empty part `[]`, order kept with microsecond ties, same-named columns of two tables, PGlite and
  node-postgres, inside a transaction, no parts throws, a part awaited alone; `findRequestScope` the same map twice
  inside a render and `null` outside, plus a new map in the next render.
- Beyond the reference: numeric, bigint and date/time columns travel as text, so `readBatch` answers exactly what a
  plain select does (the first test compares the two); measured that the reference's plain `row_to_json` changes a
  numeric past 2^53 and a `mode: "string"` timestamp.
- The main entry stays free of React: `findRequestScope` lives in `@softure-ai/db/request-scope`, `react` an optional
  peer. The README example caches a promise (`Promise.resolve` of the builder), so the query runs once per render.
- An error names the part that did not come back as an array. SQL is built only from drizzle fragments and
  identifiers; values stay parameters.
- Gates: see Progress.
