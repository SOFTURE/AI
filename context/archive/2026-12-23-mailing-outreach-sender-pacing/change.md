---
change_id: mailing-outreach-sender-pacing
title: "mailing: sender and pacing per outreach message, and a gap that holds for a backlog (issue #2008)"
status: archived
roadmap_item: null
issue: 2008
branch: claude/project-thread-38npuc
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An adopting app runs several campaigns from one mailbox, each with its own sender alias and pacing that the owner
edits at run time. The app gives the sender per queued message and the pacing per run, without rebuilding the
module; and a backlog of passed slots leaves at the configured `minGapMinutes`, not one a minute.

## Context
- Issue #2008 (labels: enhancement, `pkg: mailing`), author a member.
- `modules/mailing/src/server/outreach.ts` (`queueOutreach`, `findOutreachMailbox`),
  `src/server/outreach-dispatch.ts` (`dispatchOutreach`, `claimNext`, `getOutreachBudget`), `src/pacing.ts`
  (`getDueCount`), `src/options.ts` (mailbox pacing schema), `src/server/send-mail.ts` (`resolveRoute`).

## Scope
- `queueOutreach({ from })`: a sender for the message on the mailbox's own domain, kept with the row (new column
  `from_address`, migration 0010); the Message-ID and the send use it. A follow-up keeps its first message's sender.
- Pacing at run time: `dispatchOutreach(ctx, { mailbox, pacing })`, `getOutreachBudget(ctx, id, { pacing })`, and
  `mailing({ outreach: { resolvePacing } })` read on every run (the job handler and the admin page). Cap and warm-up
  stay counted per mailbox id.
- The bug: a claim also needs `minGapMinutes` since the mailbox's last send or live claim.
- README, CHANGELOG `## 0.3.4`, tests.
- Out of scope: per-campaign caps (the issue keeps the cap per mailbox); a new public `from` on `OutgoingMail`.

## Decisions (auto)
- The sender check: a single mailbox (`isMailbox`) whose address is on the same domain as the mailbox's `from`.
  The account signs that domain (DKIM, DMARC) and the Message-ID uses it; an alias on another domain would fail
  DMARC. A display-name-only change passes.
- The per-message sender reaches the provider through a copy of the configuration whose mailbox has that `from`
  (`getModule` finds modules by id), passed to the ledger for that one send. No public type changes and no `from`
  on `OutgoingMail`: a mail's sender stays something a request can never choose.
- Pacing precedence: the call's `pacing`, then `resolvePacing(id, ctx)`, then the static `pacing`. A mailbox still
  needs a static `pacing` to take one-to-one mail (it marks the mailbox and is the fallback). An invalid run-time
  pacing throws, naming the mailbox: it is the app's bug, not an expected failure.
- The gap counts from the latest `sent_at` or live claim of the mailbox, across days; `getOutreachBudget.dueNow`
  reflects it, so the admin page shows 0 while the gap runs.
- Version: a patch, 0.3.4. alerts, auth, billing and waitlist pin `^0.3.0`; a minor would fall outside their
  range. Every addition is optional and the migration only adds a nullable column.

## Notes
- frame skipped: the issue names both gaps, the expected behaviour and the test for the bug.
