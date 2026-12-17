---
change_id: mailing-admin-page-1804
title: "mailing: admin page for one-to-one sending (mailboxes, queue, replies, deliverability) (issue #1804)"
status: archived
roadmap_item: null
issue: 1804
branch: claude/project-thread-umtlpq
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
An adopting app that sends one-to-one mail from its mailboxes (#1795) sees what the module is doing without building
its own screen: how much each mailbox may still send today, what waits in the queue, what came back, and whether
receivers trust the sending domain (#1797). It can stop a queued message before it goes out.

## Scope
1. Admin page in `@softure-ai/mailing/next` (`MailingPage`, mounted at `/admin/mailing`), behind the app's panel guard
   (`mailing({ panelGuard, panelRole })`), in the style of the other modules' admin pages (jobs, crawler, drafts).
2. Per mailbox: today's cap, sent today, due now, queued, last reply sync and its outcome, with a flag when the last
   sync skipped messages (a gap).
3. The queue: status, scope, recipient, not before, attempts, reason, newest first, with a status filter; Cancel for a
   queued message.
4. The latest replies with their kind, recipient, scope and the start of their text.
5. The deliverability section (`DeliverabilityHealth`, #1797) on the same page.
6. Copy in the module's message dictionary, theme tokens only.

## Out of scope
- Editing message content, queueing messages or starting campaigns (the app's own screens).
- Lifting suppressions or erasing recipients from the page (server API and CLI already do it).

## Constraints
- English in the repository; no private names in public text.
- Migrations forward only, with a rollback note.
- The panel never shows a message body beyond a short reply excerpt.

## Decisions (auto)
- The last sync and its gap are recorded by the reply sync in a new table `mailing.outreach_syncs` (one row per
  mailbox, migration 0009): the jobs sync cursor keeps only the cursor, and `gap` lived only in the job's return value.
- The panel guard follows the jobs, crawler and drafts modules (`{ requireRole, authorizeRole }` from
  `@softure-ai/auth/next`, `panelRole` default `admin`); without a guard the page is not found and the action refused.
- The client part of the panel (the cancel form with `useActionState`) lives in `src/next/` like the unsubscribe page's
  client helper, so the package gets no new entry.

## Notes
- frame skipped: the issue states the need and the owner approved the placement in mailing on 2026-12-17.

## Done
`@softure-ai/mailing` has an admin page: `MailingPage` (`/next`, `/admin/mailing`) behind `mailing({ panelGuard,
panelRole })`, with per-mailbox budget and last reply sync (gap flag, stored by the sync in `mailing.outreach_syncs`,
migration `0009_create_outreach_syncs.sql`), the queue with a status filter and Cancel (`cancelOutreachAction`), the
latest replies with their kind, and the deliverability checks. Reads in `/server` (`getOutreachOverview`,
`listOutreachQueue`, `listOutreachReplies`). README, CHANGELOG (Unreleased). Mailing suite 942/942.
