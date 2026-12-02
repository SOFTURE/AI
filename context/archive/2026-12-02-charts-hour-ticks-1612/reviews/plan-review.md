---
change_id: charts-hour-ticks-1612
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (07cf64a).

- Acceptance of #1612: `dateTicks` over 23 hours with target 4 returns whole local hours, DST covered by tests in
  both directions; `LineChart` over 24 hourly points shows several hour labels.
- Compatibility: the candidate rule is unchanged; hour candidates are skipped for spans above `(4 * target + 2) * 12`
  hours, so long spans never build them and their ticks are the same. Only spans of a few days whose day ticks were
  far from the target can move to 12-hour ticks; the dated second row keeps those readable.
- Cost: at most `(4 * target + 2) * step` hourly wall clock reads per candidate, a few hundred `Intl` calls in the
  worst case, on the server.
- Unusual zones: offsets of 30 or 45 minutes and a 30-minute DST change are handled by re-snapping to the whole local
  hour; a test covers a half-hour zone.

Verdict: approved, no changes.
