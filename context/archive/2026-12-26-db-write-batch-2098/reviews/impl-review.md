# Implementation review: db-write-batch-2098

Verdict: approved after one fix (b9cdbe5).

- Finding (fixed): drizzle's `getSQLType()` names an enum bare and unquoted, so an enum of a non-public schema (or a
  mixed-case name) would not resolve in the recordset column list. Enum columns now cast to the quoted,
  schema-qualified type; the type test covers `app."Mood"`.
- Values: json columns carry the raw value, everything else the column's driver value; bigint driver values and
  non-finite floats travel as text. Anything else (e.g. a `Buffer`) is refused with the column named, never sent
  as a mangled JSON object.
- Refusals happen before the first statement (the count test proves 0 statements), so a bad call never writes half.
- Batches outside a transaction are not atomic: documented in README (D2); the transaction test proves the helper
  composes with one.
- Plan matched; no scope creep. README and CHANGELOG present; language gate clean.
