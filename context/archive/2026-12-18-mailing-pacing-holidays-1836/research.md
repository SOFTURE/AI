# Research: mailing-pacing-holidays-1836

- `getDueCount` (`modules/mailing/src/pacing.ts`) answers 0 outside `window.days` and outside the window's hours; it is
  the only gate both the dispatcher (`claimNext`) and `getOutreachBudget` use, so a holiday check there stops sends
  and shows in the budget's `dueNow`.
- The warm-up counts calendar days since the mailbox's first send (`countDaysBetween`), not sending days, so a
  holiday leaves the count as it is without any change.
- `getOutreachBudget` answers `{ mailbox, date, dayCap, sentToday, dueNow, queued }` and the admin page
  (`next/outreach-panel-rows.ts`) prints it with `admin.mailboxes.budget`; it has no field that says why the day
  sends nothing. On a weekend it currently shows the warm cap with 0 due.
- `@softure-ai/drafts` validates `workingDays.holidays` as `YYYY-MM-DD` days in the calendar's time zone
  (`modules/drafts/src/working-days.ts`, `isCalendarDay`); mailing does not depend on drafts, so it validates the
  same format itself.
- Copy lives only in `messages/en.ts` (no Polish dictionary in mailing).
