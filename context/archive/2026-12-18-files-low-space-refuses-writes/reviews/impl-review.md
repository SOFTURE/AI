# Implementation review: files-low-space-refuses-writes

Verdict: approve.

- Matches the plan; `saveFile` refuses before reading the quota or writing a blob, `createUpload` before the
  transaction, so a refusal leaves no row, blob or session (asserted).
- Boundaries tested: one byte under the floor refused, exactly at the floor accepted, unknown size accepted,
  unwritable storage left to the write's own error.
- `FilesSaveErrorCode` gains a member: named in the CHANGELOG for callers with exhaustive switches.
