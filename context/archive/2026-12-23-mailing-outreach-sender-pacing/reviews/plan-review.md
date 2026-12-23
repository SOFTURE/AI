# Plan review: mailing-outreach-sender-pacing

Verdict: approve.
- The bug phase comes first with the issue's own scenario as the red test, so the fix is proven independently of the
  features.
- Run-time pacing through both the call argument and a module option covers the job handler and the admin page,
  which take no arguments; the static `pacing` stays the switch that makes a mailbox an outreach mailbox, so no
  existing app changes behaviour.
- The sender check on the mailbox's domain keeps DKIM/DMARC alignment and the Message-ID domain; routing through a
  config copy keeps `OutgoingMail` unchanged (no request-chosen senders).
- Migration adds one nullable column with a CHECK and says how to roll back. Patch version, because four dependents
  pin `^0.3.0` and every addition is optional.
