# Implementation review: mailing-one-to-one-1795

Verdict: approve. The six phases match the plan: mailboxes route provider and sender, thread sends and `findSent`
close the lost-send gap of keyless providers, the reader contract and `gmailReader()` read a label's history in
bounded pages, the queue and dispatcher send through the delivery ledger under a per-mailbox lock, and reply sync
keeps its cursor and dedupe in `@softure-ai/jobs` sync state. Every phase has tests written with it (mailboxes,
threads, gmail, gmail-reader, fake-reader, replies, pacing, outreach, outreach-replies, outreach-privacy); the mailing
suite passes 851/851, typecheck, ESLint, the language gate, the build and the doctor are green.

## Findings
1. Suggestion, accepted as is: `syncOutreachReplies` classifies a matched message before `processSyncItem` checks its
   dedupe, so a message re-read after a failed run is classified again (one more call of the app's classifier). This
   keeps a slow classifier outside the item's transaction; re-reads only follow a failure, so the extra cost is
   bounded.
2. Suggestion, accepted as is: one send per mailbox and dispatch run caps the pace at the schedule's interval. With the
   default 3-minute gap and a 1-minute schedule it is never the limit; documented under Limitations.
3. Warning, fixed in this change: outreach rows hold addresses, content and reply text, while the module declared no
   personal data. Added `exportOutreachRecipient` / `eraseOutreachRecipient` by address (the recipients have no
   account, so the module's per-user privacy flags stay off) and the GDPR section says so.
4. Warning, fixed in this change: the example app's migration e2e lists every migration; `mailing 7 create_outreach`
   added.
