---
change_id: mailing-outreach-lost-replies
title: "mailing: replies are no longer lost after an expired cursor or in a new conversation (issue #2012)"
status: archived
roadmap_item: null
issue: 2012
branch: claude/project-thread-fpyrow
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An opt-out must stop the next follow-up however it reaches the mailbox: also when the worker was down longer than the
provider keeps its history, and when the recipient writes a new mail instead of answering in the conversation.

## Context
- Issue #2012 (labels: bug, `pkg: mailing`), author a member; found by an adopting app on `@softure-ai/mailing` 0.3.2.
- `modules/mailing/src/jobs/outreach-jobs.ts` (`syncOutreachReplies`, `syncMailbox`, `findRepliedMessage`),
  `src/contract.ts` (`MailboxReader`), `src/providers/gmail-reader.ts`, `src/testing/fake-reader.ts`.
- Related: #2013 (gmailReader labels, own thread, touches `gmail-reader.ts`); #2008, #2011 and #2014 change mailing
  in parallel.

## Scope
- `MailboxReader.listReceivedSince(since, { signal })`, optional: the ids of the messages received since a time. On
  `cursor_expired` the sync reads them from the time the stored cursor last moved, skips replies already stored, and
  moves to the current point; `gap` stays true only when the reader has no such method or its list was cut short.
- `gmailReader` implements it (users.messages.list, `after:` in seconds, the reader's label); the fake reader too.
- A message in no known conversation and quoting no Message-ID of ours is matched by its sender: the latest sent
  one-to-one message of the mailbox to that recipient key, sent before it arrived.
- README, CHANGELOG under `## Unreleased`, tests.
- Out of scope: several labels in gmailReader (#2013); a version bump or release (the coordinator releases
  #2011 to #2014 together).

## Decisions (auto)
- The time to read from is the `updated_at` of the mailbox's jobs sync cursor (the last sync that moved it), less one
  hour for clock skew between the worker and the provider; duplicates are cheap because stored replies are skipped
  before they are fetched.
- The current point is taken before the list, so mail arriving during the recovery is read by the next sync.
- A list cut short (the reader's page limit) is read as far as it goes and the sync still reports `gap: true`, so the
  admin page keeps warning.
- Matching by sender takes the latest sent message of that mailbox to the same recipient key, across scopes: an
  opt-out suppresses the address for every scope anyway, and the reply joins the conversation whose follow-ups wait.
- No version bump: the CHANGELOG entry goes under `## Unreleased` per the coordinator's brief.

## Notes
- frame skipped: the issue names both gaps and the expected behaviour.
- Archived 2026-12-23: replies are matched by sender in a new conversation and read by time after an expired cursor.
