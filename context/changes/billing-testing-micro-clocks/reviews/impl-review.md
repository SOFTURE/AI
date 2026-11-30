# Implementation review: billing-testing-micro-clocks

Verdict: approve.

- Matches the plan: `trialEndsAt` and `paidUntil` take `Date | string`; a string is validated (explicit offset, at
  most six fractional digits, a real date) before anything is written, then bound as a parameter with
  `::timestamptz`. The insert and the conflict update write the same values, so a second call with a string
  overwrites to the microsecond too.
- The returned `EntitlementRecord` keeps `Date` fields, parsed from the string; existing callers compile and behave
  as before (the `Date` path is unchanged).
- Tests: the issue's acceptance (write `"2026-12-30T12:00:00.123456Z"`, read it back unchanged) through `to_char … US`
  in UTC, an offset string normalised to UTC, an overwrite, and three malformed strings that throw and write no row.
- README "Test fixtures" and CHANGELOG `## Unreleased` describe the new input; `TestEntitlementClock` is exported.
- No finding.
