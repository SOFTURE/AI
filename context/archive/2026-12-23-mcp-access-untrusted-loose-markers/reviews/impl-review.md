# Implementation review: mcp-access-untrusted-loose-markers

Verdict: approve.
- Every variant of the issue's table, plus dashes, Hangul fillers, combining marks, angle brackets and a full-width
  slash, is defused for the closing marker; the opening marker matches with a look-alike colon or comma. Each test
  also checks that `wrap` ends with exactly one closing marker.
- Ordinary text, `[[Note content]]`, `[NOTE]`, already rounded `(/NOTE CONTENT)` and near misses (`NOTES`) are left
  unchanged; defusing its own output changes nothing.
- No two unbounded runs follow each other: every gap is `{0,16}`, and letter, symbol and gap classes do not overlap.
  40 000 characters of hostile input run well inside the 1 s test bound.
- The API and its types are unchanged. The defused form changed (round brackets instead of a joiner), stated in the
  CHANGELOG under `## Unreleased`; no version bump, the batch release adds it.
