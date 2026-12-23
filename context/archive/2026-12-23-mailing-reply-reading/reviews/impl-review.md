# Implementation review: mailing-reply-reading

Verdict: approve.
- Own text: one pass over the lines. Quoted lines go and end a signature; a marker is decided by the next non-empty
  line (a quote: an attribution, only it goes; anything else: a forwarded or Outlook-style original, the rest goes).
  An answer below a quote or between quoted lines is kept, so the issue's "no thanks" reads as `opt-out`. The
  existing cases (top posting, signature, `-----Original Message-----`, `_____`, an app marker) give the same result.
- Wrapped attribution: a window of up to three non-empty, unquoted lines joined by a space; refused when a later line
  of the window is a marker by itself, so "On second thought, no thanks." above a real attribution stays. Each line is
  tested in at most three windows and every marker is anchored: linear on hostile input (tests at 30 000 lines and a
  200 000-character line stay far below 500 ms).
- Delay: `isDelayNotice` only for delivery messages (mailer daemon or delivery-status report); `Action: delayed`
  with no `Action: failed` in the text, or an anchored delay subject, so a failure report whose quoted subject says
  "delay" stays a bounce. `classifyReply` gives `auto-reply`; the job path stores it and suppresses nobody.
- No migration, no type change, no version bump: CHANGELOG under `## Unreleased`; the release is combined with the
  other mailing issues.
