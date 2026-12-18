---
change_id: mailing-pacing-holidays-1836
title: "mailing: holidays in one-to-one pacing (issue #1836)"
status: archived
roadmap_item: null
issue: 1836
branch: claude/project-thread-1oz2u8
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
A mailbox paced Monday to Friday sends no one-to-one mail on the days the app names as holidays, with the same
`YYYY-MM-DD` list `@softure-ai/drafts` takes in `workingDays.holidays`, so an adopting app keeps one calendar.

## Context
- Issue #1836 (gap): `mailboxes.<id>.pacing.window.days` is weekly only; cold first mails still go out on 1 May,
  11 November or 24 to 26 December.
- Pacing is pure (`modules/mailing/src/pacing.ts`); the dispatcher and `getOutreachBudget` both call `getDueCount`.

## Scope
- In: `pacing.holidays`; no slots on a holiday; `getOutreachBudget` answers cap 0 with the reason; the admin page's
  budget line says why; tests; README; CHANGELOG under `## Unreleased`.
- Out: a separate `skipDates` option (a one-off day off is one more date in the same list); a release (rides the
  next mailing release).

## Notes
- frame skipped: the issue names the gap, the shape and the acceptance tests.

## Done
- `mailboxes.<id>.pacing.holidays` (`YYYY-MM-DD`, local) gets no one-to-one sends; the next working day sends as
  usual; the warm-up count is unaffected.
- `getOutreachBudget` answers `dayOff` and `dayCap: 0` on a day off; the admin page says why.
- Rides the next `@softure-ai/mailing` release (`## Unreleased`).
