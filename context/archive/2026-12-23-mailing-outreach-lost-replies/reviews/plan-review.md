# Plan review: mailing-outreach-lost-replies

Verdict: approve.
- Each gap of the issue gets its own phase with the issue's scenario as the red test; the opt-out in a new mail is
  checked end to end (stored, suppressed, follow-up skipped).
- The reader method is optional, so a custom reader keeps compiling and keeps today's behaviour (`gap: true`).
- Reading the time from the jobs cursor needs no migration, which avoids a numbering clash with the parallel mailing
  changes; the one-hour margin only re-lists, and stored replies are skipped before they are fetched.
- Taking the current point before the list leaves no window between the list and the new point.
- gmailReader keeps one label here; #2013 extends the same method to several labels.
- No bump: the release of #2011 to #2014 is the coordinator's.
