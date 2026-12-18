# Implementation review: mailing-role-addresses

Verdict: approve. Matches the plan: the placeholder check makes no DNS call and the role check no probe, each locked by
a test whose resolver or probe fails when asked; the finding order is locked for syntax, null MX, no mail server, DNS
error and disposable. `info@`, `contact@`, `office@` stay deliverable. No findings.
