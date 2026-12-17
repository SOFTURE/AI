# Research: mailing-admin-page-1804

## What exists
- `getOutreachBudget(ctx, mailbox)` (`server/outreach-dispatch.ts`): date, dayCap, sentToday, dueNow, queued.
- `listOutreachMailboxIds(ctx)`: mailboxes with pacing. Mailboxes with a `reader` are synced by
  `syncOutreachReplies` (`jobs/outreach-jobs.ts`), whose result carries `started`, `gap`, `failed`, but nothing is
  stored besides the jobs sync cursor (`jobs.sync_cursors`: cursor, updated_at).
- `cancelOutreach(ctx, id)`: queued only, returns boolean.
- `outreach_messages` / `outreach_replies` tables (migration 0008); replies carry `kind`, `received_at`, `text_body`.
- `DeliverabilityHealth` + `getDeliverabilityHealth` (`next/deliverability-health.tsx`): a ready section.
- Admin page pattern: `modules/jobs` (client panel with `useActionState` forms, `JobsFormState`), `modules/crawler`
  and `modules/drafts` (`panelGuard` zod custom option, `panelRole` default `admin`, page `notFound()` without a guard,
  `requireRole` before reading, routes `panel: /admin/<module>` in `module.json`, mount entry).

## Gaps
- Last sync time and gap are not persisted: needs a small table (or a dependency on jobs' table, which mailing keeps
  optional). Chosen: `mailing.outreach_syncs`.
- No panel options in mailing yet.

## Risks
- The example app's migrations page e2e lists every migration (see #1797's change): the new 0009 must be added there.
- `module.test.ts` asserts the table list and the parsed options.
