# Implementation review: mailing-gmail-reader-labels

Verdict: approve.
- `labelIds` resolves once: several labels list the mailbox's whole history (no `labelId`) and keep the
  `messagesAdded` whose message carries one of them, or carries no labels; one label sends today's request. The page
  loop and its page-limit cursor (last record id read) are unchanged, so one cursor still serves every label.
- Ids go through one `Set`, so a message seen on two pages or under two labels is listed once.
- The wire schema reads `labelIds` as optional (`nullish`), so an answer without it still parses.
- `labelId` and `labelIds` together, an empty list or an empty label throw with the value: it is the app's bug.
- No version bump (the coordinator releases the mailing issues together): CHANGELOG `## Unreleased`; README "Readers"
  names the spam case. Gates: `npx vitest run modules/mailing` 1021 passed, `npm run typecheck`, ESLint green.
- After merging master (#2012's `listReceivedSince`): the list by time reads every label of `labelIds`, one list per
  label (several `labelIds` in one Gmail list mean all of them at once), `includeSpamTrash` for `SPAM`/`TRASH`, merged
  by id. Covered by a test; `npx vitest run modules/mailing` 1042 passed.
