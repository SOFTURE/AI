---
change_id: mailing-outreach-answers
title: "mailing: an answer goes to the address a reply came from, in the reply's conversation (issue #2014)"
status: archived
roadmap_item: null
issue: 2014
branch: claude/project-thread-jmdd3z
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
A company often answers a one-to-one mail from another address than the one it was written to. An adopting app
queues an answer to that reply into the same conversation, to the address the reply came from, with `In-Reply-To`
on the reply's own `Message-ID`, instead of refusing it or sending it as a new conversation.

## Context
- Issue #2014 (labels: enhancement, `pkg: mailing`), author a member.
- `modules/mailing/src/server/outreach.ts` (`queueOutreach`), `src/server/outreach-dispatch.ts`
  (`settleFollowUps`, `readThreadContext`, `sendClaimed`), `src/jobs/outreach-jobs.ts` (`handleMessage`),
  `src/server/outreach-privacy.ts`, `src/schema.ts`, migrations 0008 and 0010.
- Parallel mailing changes: #2011, #2012, #2013 (other threads); the coordinator releases #2011 to #2014 together.

## Scope
- The reply sync stores the reply's sender address and its `Message-ID` (migration 0011).
- `queueOutreach({ answers: <reply id>, scope, text })`: goes to the reply's sender, in the reply's conversation
  (after the message the reply matched), `In-Reply-To` the reply's `Message-ID`, `References` the chain plus it.
  Both the reply's sender and the conversation's first recipient are checked for suppression, at queue and at send.
  `skipIfReplied` counts only replies stored after the answered one.
- Privacy: access and erasure requests also cover replies sent from the address.
- README, CHANGELOG under `## Unreleased`, tests. No version bump (the coordinator releases).
- Out of scope: changing `follows` (it keeps going to the first recipient); matching replies in a new conversation
  (#2012).

## Decisions (auto)
- `answers` and `follows` are exclusive; `answers` implies the follow-up of the reply's matched message, so the
  row's `follows_id` is that message and `answers_id` the reply. Every existing rule on follow-ups (wait for the
  parent's send, cancel with it, cooldown ignored) applies unchanged.
- A reply stored before migration 0011 has no sender: answering it is `mailing.invalid_input`.
- `to` with `answers` must be the reply's sender (by recipient key), else `mailing.invalid_input`.
- "Stored after" compares `(created_at, received_at)` of the replies, so two replies stored in one sync run are
  still ordered by arrival.

## Notes
- frame skipped: the issue names the gap, the expected behaviour and the API shape.
