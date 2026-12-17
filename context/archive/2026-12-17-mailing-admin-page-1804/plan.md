# Plan: mailing-admin-page-1804

## Approach
Read functions on the server side, a sync-state row written by the reply sync, a panel component fed with rows
prepared on the server, one server action (cancel) behind the panel guard, and a page that mounts the outreach panel
and the deliverability section.

## Phases
1. **Sync state** (TDD): migration `0009_create_outreach_syncs.sql` (`mailbox` pk, `synced_at`, `outcome`
   `started|ok|gap|<read failure>`, `gap_at`), schema, `syncOutreachReplies` records each mailbox's outcome.
   Done when: outreach-replies tests assert the row after a first sync, a normal sync, a gap and a failure.
2. **Read API** (TDD): `server/outreach-admin.ts`: `getOutreachOverview` (budget per paced mailbox, sync row,
   whether it reads replies), `listOutreachQueue` (newest first, optional status, limit), `listOutreachReplies`
   (latest, joined with the message's recipient and scope, excerpt). Done when: tests with pglite.
3. **Panel** (TDD): options `panelGuard` / `panelRole`, `module.json` route `panel` and mount, messages `admin.*`,
   `toOutreachPanelData` (rows in the app's copy and time zone), `OutreachPanel` client component (mailboxes, queue with
   filter links and Cancel, replies), `cancelOutreachAction` (guard first, then the form), `MailingPage`.
   Done when: render tests (static markup), action tests (forbidden without guard / role, cancels a queued one,
   refuses a sent one), page not found without a guard.
4. **Docs and gates**: README section, CHANGELOG Unreleased, example migration e2e list. Done when: typecheck, lint,
   language, mailing tests, build, doctor green.

## Done when
All phases ticked with evidence; gates green; PR with `Closes #1804` merged; master CI green.

## Progress
- [x] 1 Sync state: migration `0009_create_outreach_syncs.sql`, `outreachSyncs` schema, `syncOutreachReplies` records
  `started` / `ok` / `gap` / `unavailable` / `refused` per mailbox and keeps `gap_at`; health check reads the table.
  Evidence: `tests/outreach-replies.test.ts` 11/11 (new case: first run, gap, refused, ok).
- [x] 2 Read API: `getOutreachOverview`, `listOutreachQueue` (status filter, limit 1 to 500), `listOutreachReplies`
  (join with the message, 200-character excerpt), `isOutreachStatus`, `OUTREACH_STATUSES` in `/server`. Evidence:
  `tests/admin-page.test.tsx` read API cases 2/2.
- [x] 3 Panel: options `panelGuard` / `panelRole`, route `panel` `/admin/mailing` and mount entry, copy `admin.*` and
  `mailing.not_cancellable`, `toOutreachPanelData`, client `OutreachPanel`, `cancelOutreachAction`, `MailingPage`
  (outreach panel plus `DeliverabilityHealth`), `next/cache` declaration. Evidence: `tests/admin-page.test.tsx` 8/8
  (rows, page for the role, not found without guard or role, cancel, not cancellable, forbidden), architecture test
  (only compiled `sft:` classes) green.
- [x] 4 Docs and gates: README (one-to-one admin bullet, options, mounting, migration row, routes), CHANGELOG
  Unreleased, example migration e2e list (`mailing 9 create_outreach_syncs`). Evidence: `npx vitest run
  modules/mailing` 41 files / 942 passed; `npm run typecheck`, ESLint on `modules/mailing`, `npm run lint:language`,
  `npm run build` and `npx softure-skills doctor` green. `tests/repo/deploy-workflows.test.ts` cannot run in this
  container (no `ssh-keygen`); CI runs it.
