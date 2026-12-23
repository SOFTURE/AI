# Research: mailing-outreach-lost-replies

## Findings
- `syncMailbox` on `cursor_expired` calls `getCursor` and moves the jobs sync cursor there with `gap: true`; nothing
  between the old point and now is ever read. Gmail keeps history about a week, so a worker down longer loses mail.
- `findRepliedMessage` matches by `provider_thread_id`, then by a quoted Message-ID (bounces). A new mail from the
  recipient has a new thread and quotes nothing, so `handleMessage` skips it as not ours.
- `settleFollowUps` skips a queued follow-up when any message of its parent's thread has a reply of kind reply,
  opt-out or bounce. A reply linked to the latest sent message to that recipient therefore skips that conversation's
  follow-ups; an opt-out or bounce also suppresses the address (`suppressRecipient`).
- `outreach_messages.recipient_key` is `getRecipientKey(address)` (PBKDF2 with `SOFTURE_EMAIL_KEY_SECRET`), the same
  function `queueOutreach` uses; `InboundMessage.fromAddress` is lowercase and bare.
- The jobs sync cursor row (`jobs.sync_cursors`, exported as `jobSyncCursorsTable` since jobs 0.1.7, the peer floor)
  has `updated_at`, set on every move, i.e. the end of the last sync that read the history.
- Gmail `users.messages.list` takes `q=after:<epoch seconds>` and `labelIds`, pages of up to 500 ids, newest first.
- `processSyncItem` dedupes by item id, but `handleMessage` classifies (maybe with an LLM) before it; re-listed
  messages that are already stored should be skipped before the fetch.

## Options
1. Optional reader method listing by time + match by sender address (chosen, the issue's proposal).
2. Keep the old cursor and ask the provider for an older history: impossible, the provider has dropped it.
3. A mailing table remembering the last successful read time: needs a migration while #2011 to #2014 change
   mailing in parallel; the jobs cursor already carries the time.
