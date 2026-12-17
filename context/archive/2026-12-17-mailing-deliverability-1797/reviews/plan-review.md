---
change_id: mailing-deliverability-1797
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and the package on the PR #1807 branch (47bb258).

- Scope covers every ask of the issue: the DMARC parser and idempotent store with per-day pass rate and failing
  sources, the blocklists with the test-entry guard and a TTL cache, address verification with the four outcomes and
  catch-all detection, the per-day per-group rates with thresholds and a sample floor, the jobs schedule, the admin
  section and the alert hook. The done criteria (fixtures from three reporters, listed / clean / refused, no MX /
  catch-all / timeout, thresholds and the floor) each have a test in the phase that builds them.
- Safety: no DTD in the XML reader (no entity expansion), a decompression cap, a probe that never sends DATA and is
  off by default, recipients stored as keys and coarse groups only.
- Compatibility: additive (new tables, a nullable column, new exports, a new option); the claim statement changes only
  by one column. Migration 0007 may collide with #1795's numbering: whichever merges second renumbers.
- Risk: the default disposable and free-mail lists are short by design; both are options.

Verdict: approved, no changes.
