# Plan review: privacy-verified-email-match

Verdict: approve. The proof uses rows auth already writes and an address that never changes, so no migration and no
backfill. Matching account rows by `userId` keeps everything the account itself recorded. The range bump is needed:
an app with auth 0.2.25 and the new waitlist would import a missing function, and `defineSoftureConfig` rejects the
pair first. The tests cover the attack path (password-only account with someone's address) for both export and
erasure, and the legitimate path (provider identity). Other auth dependents are untouched.
