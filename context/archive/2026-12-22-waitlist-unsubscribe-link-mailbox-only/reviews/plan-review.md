# Plan review: waitlist-unsubscribe-link-mailbox-only

Verdict: approve. The option stays in the schema, so every existing config parses; only the answer loses a field that
was optional. The example app and its e2e do not use the option (checked with grep). The welcome mail keeps the
person's unsubscribe link, so nobody loses the way out. No new dependency.
