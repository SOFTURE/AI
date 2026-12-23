---
change_id: mailing-gmail-reader-labels
title: "mailing: gmailReader reads several labels, so replies in spam are seen (issue #2013)"
status: archived
roadmap_item: null
issue: 2013
branch: claude/project-thread-8rp9ov
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
A reply that Gmail files under `SPAM`, or that a filter archives under another label, is read like one in the inbox,
so an opt-out in it stops the next follow-up. One reader and one stored cursor per mailbox still do the job.

## Context
- Issue #2013 (labels: none at filing, `status: in progress`), author a member; related to #2012 (another thread).
- `modules/mailing/src/providers/gmail-reader.ts` (`gmailReader`, `listChanges`), README "Readers", CHANGELOG.

## Scope
- `gmailReader({ labelIds })`: several labels, default `["INBOX"]`; `labelId` stays as a deprecated alias.
- `listChanges` reads them with one shared history point (Gmail's `historyId` is one per mailbox) and lists each
  message id once. With one label the request is today's (`labelId` filter).
- `labelIds` is exposed on the reader options so a list-by-time read (#2012) uses the same labels.
- README, CHANGELOG `## Unreleased`, tests.
- Out of scope: a version bump or release (the coordinator releases #2011 to #2014 together); `listReceivedSince`
  (#2012).

## Decisions (auto)
- Several labels: one history listing without a `labelId` filter, keeping the `messagesAdded` whose message carries
  one of the labels. Gmail's `history.list` takes one `labelId`, and one listing per label would need a cursor per
  label once the page limit cuts a listing short. A record without `labelIds` is kept: mail outside our
  conversations is skipped later anyway, while a dropped reply cannot be recovered.
- One label keeps the server-side filter, so the default reader sends the same requests as before.
- Both `labelId` and `labelIds`, or an empty `labelIds`, throw: it is the app's bug.

## Notes
- frame skipped: the issue states the problem, the expected shape and the constraint (one reader, one cursor).
