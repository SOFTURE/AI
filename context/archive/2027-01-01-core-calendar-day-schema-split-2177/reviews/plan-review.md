# Plan review: core-calendar-day-schema-split-2177

Verdict: approved (auto).

- Scope matches `change.md` and #2177's proposal: the schema in a module of its own, re-exported from the same entry,
  `"sideEffects": false` (already set), and a bundle guard for an entry that imports only `toCalendarDay`.
- D1 widens the split to the two sibling schemas; justified by the research (the same helpers reach them) and it
  changes no public name.
- The guard has a positive control (each schema still brings zod), so a broken resolver cannot pass it vacuously.
