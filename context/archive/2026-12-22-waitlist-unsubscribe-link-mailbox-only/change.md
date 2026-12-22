---
change_id: waitlist-unsubscribe-link-mailbox-only
title: "waitlist: the unsubscribe link reaches a person only through their mailbox"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-00spoo
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A finding of the package review (#1876) for `modules/waitlist`: with `unsubscribeLinkOnSuccess`, the join answer
handed out the signed unsubscribe link of an address the form had just added. Submitting the form does not prove that
the person controls the address, and the link is a lasting credential for it. The link must reach a person only
through their mailbox.

## Context
- `joinWaitlistAction` returned `unsubscribeUrl` with `status: "ok"` for the request that created the sign-up
  (without double opt-in; with it the answer is `confirmation_sent` and never carried a link).
- Every list mail the module sends (the welcome mail) already carries the unsubscribe link, appended by mailing.

## Scope
- `joinWaitlistAction` never returns `unsubscribeUrl`; `unsubscribeLinkOnSuccess` is kept in the schema as a deprecated
  option that changes nothing, so an app that sets it still starts.
- The setup check no longer asks for `MAILING_UNSUBSCRIBE_SECRET` because of that option.
- JSDoc, README, CHANGELOG; version 0.6.0.
- Out of scope: `WaitlistForm` still shows a `state.unsubscribeUrl` an app's own action sets.

## Decisions (auto)
- Drop the link from the answer rather than move it behind double opt-in: with double opt-in the only proven moment is
  the confirmation page, and carrying the link there would put the credential in that page's URL; the welcome mail
  already gives it to the proven mailbox.
- Keep the option as a deprecated no-op instead of refusing it: no app breaks on upgrade; the type stays the same.
- Minor (0.6.0): only the example app depends on the package (`file:`), and the behaviour of an option changes.

## Notes
- research skipped: the change removes one branch of the join action; the earlier changes
  (`2026-10-09-waitlist-unsubscribe-link-new-only`, `2026-10-07-waitlist-list-adoption`) cover the code.
- frame skipped: the review finding names the problem and the fix.
