---
change_id: config-language-grafana-rules-1595
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (b1b5dea).

- Acceptance of #1595: the adopting app's file with Polish titles and annotations passes at the documented path
  (phase 1 tests), so `grafana check` needs no `--rules`.
- Safety: the skip is by value inside parsed JSON at one path, like #1590; keys, uids, queries, labels and every other
  file stay checked; a file that does not parse is checked in full.
- Known looseness (inherited from #1590): a string equal to a skipped title elsewhere in the same file passes; it is
  the same owner text.
- Nested monorepo apps are covered by the suffix match.

Verdict: approved, no changes.
