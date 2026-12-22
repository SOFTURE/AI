# Implementation review: waitlist-unsubscribe-link-mailbox-only

Verdict: approve. The diff matches the plan. `joinWaitlistAction` answers every successful sign-up without double
opt-in with `{ status: "ok" }`; nothing in the module builds an unsubscribe link outside the mails. The setup check no
longer reads the unsubscribe secret for the option, while the welcome mail still needs it through mailing. A config
that sets `unsubscribeLinkOnSuccess` still parses (test). README, JSDoc and CHANGELOG 0.6.0 describe the deprecation;
the package's description no longer lists the link.
