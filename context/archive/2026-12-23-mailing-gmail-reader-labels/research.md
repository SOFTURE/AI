# Research: mailing-gmail-reader-labels

## Findings
- `gmailReader` lists `users.history.list` with `historyTypes=messageAdded` and one `labelId` (default `INBOX`), up
  to `GMAIL_HISTORY_MAX_PAGES` pages; on the page limit the cursor becomes the last record id read (`hasMore`).
- Gmail's `history.list` takes a single `labelId`. Without it, the history covers every label (spam included), and
  each `messagesAdded[].message` carries `id`, `threadId` and `labelIds`.
- `historyId` is per mailbox, so one cursor serves every label; `getCursor` reads it from the profile.
- The reply sync (`syncOutreachReplies`) matches messages to our conversations and skips the rest, so an extra id
  costs one `getMessage`, never a wrong reply.
- #2012 adds `listReceivedSince` to the reader (users.messages.list by time); its thread agreed to filter by the
  same labels once this lands (labels in `q` as `{in:inbox in:spam}`, since several `labelIds` params are AND).

## Options
1. One unfiltered listing, filtered by the message's `labelIds` (chosen: one cursor, one page loop).
2. One listing per label from the same start point: needs a cursor per label after a page limit; rejected.
3. A second reader for `SPAM`: one reader and one cursor per mailbox; rejected by the issue.
