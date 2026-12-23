---
change_id: privacy-verified-email-match
title: "waitlist, privacy: export and erasure reach email-keyed rows only for a proven address (issue #1973)"
status: archived
roadmap_item: null
issue: 1973
branch: claude/project-thread-mr6ufm
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
The GDPR export and erasure of an account must reach the rows recorded under an email address before the account
existed (a waitlist sign-up and its email-keyed consents) only when the account has proven that it owns the address.
Today they match by the account's email alone, and password registration does not confirm the address.

## Context
- Issue #1973 (labels: bug, security, pkg: waitlist, pkg: privacy, pkg: auth).
- `modules/waitlist/src/server/privacy.ts` matches `signups.email = users.email`;
  `modules/privacy/src/server/consents-contributor.ts` matches `consents.email_key = getEmailKey(users.email)`.
- `auth.users.email` never changes after the account is created; auth keeps two records that prove the address:
  `auth.identities` (the verified email a provider sent) and `auth.invitations` (a link mailed to the address and
  accepted by the account).

## Scope
- `@softure-ai/auth/server`: `findVerifiedAccountEmail(db, userId)`, the account's email when an identity or an
  accepted invitation proves it, otherwise null. Version 0.2.26 (the dependents need the new export).
- `@softure-ai/waitlist` and `@softure-ai/privacy`: their contributors use it; account-keyed consents stay matched by
  `userId`. Their auth range becomes `^0.2.26`. Tests, README section 11 / GDPR, CHANGELOG under Unreleased.
- Out of scope: a verified-email state for password registration; `copyAccount` (an operator tool, not reachable by
  the account holder).

## Decisions (auto)
- Prove ownership with what auth already records (a provider's verified email, an accepted mailed invitation) instead
  of adding a verification flow to password registration: no migration, no new mail, and it closes the gap now. An
  OIDC sign-in with the same address links and takes over an unverified password account, so the real owner of the
  address gets the identity that proves it.
- A password-only account gets no email-keyed rows in its export and does not erase them. The person still reaches
  them through the mailbox (the unsubscribe link of the list mails withdraws the consents and the sign-up), and a
  later provider sign-in with the address brings them into the export.
- The rule lives in auth (one function) rather than in each contributor, so a future proof (a confirmed address)
  changes one place.
- auth is bumped to 0.2.26 in this change because `module.json` ranges of waitlist and privacy must name a version
  that has the export; waitlist and privacy versions are left to the batch release.

## Notes
- frame skipped: the issue names the problem and the direction.
