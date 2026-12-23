---
change_id: mailing-reply-reading
title: "mailing: opt-outs below a quote, wrapped attributions and delay notices in replies (issue #2011)"
status: archived
roadmap_item: null
issue: 2011
branch: claude/project-thread-wioxpj
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An answer to a one-to-one mail is read by what its sender wrote wherever it stands, so an opt-out written below a
quote or between quoted lines stops the sequence; an attribution wrapped over a few lines still marks the quote; and
a delivery delay notice no longer suppresses an address that may still receive the mail.

## Context
- Issue #2011 (author a member), found by an adopting app that sorts replies.
- `modules/mailing/src/replies.ts` (`stripQuotedText`, `isBounce`, `classifyReply`), used by
  `src/jobs/outreach-jobs.ts` (`handleMessage`: a `bounce` suppresses the recipient).

## Scope
- `stripQuotedText` keeps the sender's own text before, between and after quoted blocks; a marker followed by a
  quote is an attribution and only that line goes; a marker followed by unquoted text (a forwarded or Outlook-style
  original) still ends the own text; a signature is skipped up to the next quote.
- Markers are also tried on an attribution wrapped over up to three lines.
- `isBounce` is false for a delay notice (`Action: delayed` in the text, or a delay subject); `isDelayNotice` is
  exported, and `classifyReply` reads a delay as `auto-reply`.
- README, CHANGELOG under `## Unreleased`, tests.
- Out of scope: a hard and soft bounce told apart (the issue names it as optional); the version bump and release
  (the coordinator releases #2011 to #2014 together).

## Decisions (auto)
- A delay is an `auto-reply`: an automatic message that must not suppress; no new `ReplyKind`, so no schema change.
- A wrapped attribution is a window of up to three adjacent non-empty, unquoted lines joined by a space, used only
  when no later line of the window is a marker by itself (a line of the sender's own text right above a real
  attribution is never swallowed).
- Hard and soft bounces stay one kind: the issue lists it as optional, and the reader's text does not carry the
  delivery-status part's `Status` reliably.

## Notes
- frame skipped: the issue names the three gaps and the expected behaviour.
