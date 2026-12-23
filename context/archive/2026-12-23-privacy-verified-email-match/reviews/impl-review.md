# Implementation review: privacy-verified-email-match

Verdict: approve. `findVerifiedAccountEmail` answers the account's email only through an identity or an accepted
invitation with the same address, in one query with correlated `EXISTS`; a malformed id never reaches the database.
Both contributors call it in place of reading `users.email`; privacy still matches `consents.user_id` for every
account (and for an id with no account, as before), so nothing the account recorded itself drops out. The tests fail
on the old code (3 failures: export and erasure by a password-only account holding someone's address) and pass on the
new one; auth, waitlist and privacy suites pass (942 tests), typecheck, ESLint and the language gate pass. Ranges:
waitlist and privacy need auth `^0.2.26` in package.json, module.json and the inline manifest (privacy's module test
names the range). README GDPR sections and CHANGELOGs describe the rule; auth's entry is under 0.2.26, waitlist's and
privacy's under Unreleased for the batch release.
