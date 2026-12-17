---
change_id: mailing-deliverability-1797
verdict: approved
---

# Implementation review

Reviewed the diff against plan.md and issue #1797.

- Every ask is covered: DMARC aggregate reports (XML, gzip, ZIP with a data descriptor) parsed and stored once per
  reporter, report id and row, with a daily pass rate and failing sources; blocklists with the test-entry guard
  (`127.255.255.x`, SURBL's `127.0.0.1`, foreign answers and a missing test entry read `unknown`) and a TTL cache that
  never keeps an unknown answer; address verification with the four verdicts, the A fallback, null MX, disposable
  domains and the SMTP probe with catch-all detection; daily counts per provider group from the ledger and the
  reported events, graded with thresholds and the sample floor; the jobs schedule, the admin section and the alert
  hook.
- Done criteria: fixtures shaped like Google's, Microsoft's and Yahoo's reports; listed / clean / refused resolver;
  no MX / catch-all / timeout; the thresholds at their edges and `n/a` below the floor. Each has a test.
- Safety: the XML reader refuses any declaration (no DTD, no entity expansion) and is linear (`indexOf` scanning);
  unpacking is capped by zlib's `maxOutputLength` and the declared ZIP size; the probe never sends DATA and is off by
  default; the ledger and the event table hold keys and coarse groups only; nothing of an address is logged.
- Compatibility: additive. The claim statement writes one more column; the options schema gains an optional field;
  `checkMailingTables` reads the new tables, so an app must run `softure migrate` (as for any migration).
- Found and fixed during review: GROUP BY on an expression with a time-zone parameter is a different expression to
  Postgres (grouped by position now); the probe's QUIT was dropped by an immediate destroy.
- Left for later: a `softure-mail` command for DMARC import and address checks, and the admin page itself (#1804).

Verdict: approved.
