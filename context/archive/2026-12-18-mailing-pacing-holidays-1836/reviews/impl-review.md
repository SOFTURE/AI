# Implementation review: mailing-pacing-holidays-1836

Verdict: approve.

- Matches the plan: `pacing.holidays` validated as real `YYYY-MM-DD` days (`2026-02-30` and timestamps refused),
  default `[]`; `getDueCount` asks `getDayOff`, so the dispatcher's claim and the budget share one rule.
- The issue's acceptance test is in: a holiday inside the window sends nothing through `dispatchOutreach`, the budget
  answers `dayCap: 0, dayOff: "holiday"`, and the next working day sends with the warm cap.
- The warm-up keeps counting calendar days (`readDay` is untouched; on a day off it is not even read).
- D2's weekend change is visible only in `getOutreachBudget` and the admin page; both tests updated.
- No migration, no new dependency; English copy only under `admin.mailboxes`, the dictionary type follows `en`.
