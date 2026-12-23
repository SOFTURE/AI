# Research: privacy-verified-email-match

## Findings
- `auth.users.email` is set at creation (`register.ts`, `oidc/accounts.ts`, `invitations.ts`) and never updated
  (`grep update(users)`: password, last login, display name only).
- `auth.identities.email`: the verified email the provider sent at the last sign-in (migration 0005). The allowlist
  accepts only verified emails (`oidc/allowlist.ts`, `oidc/github.ts`).
- `auth.invitations`: `accepted_user_id` is set in the registration transaction when the account is created from the
  mailed link, `email` is the invited address (migration 0007).
- Password resets prove the mailbox at reset time but the row is deleted on use: no lasting record.
- `@softure-ai/auth` root exports `identities` and `invitations` tables; the waitlist range is `^0.2.0`, privacy
  `^0.2.18` (package.json and module.json `dependsOn`). A new server export needs both ranges raised.
- Tests: `modules/waitlist/tests/privacy.test.ts` registers by password and expects the sign-up in the export;
  `modules/privacy/tests/consents-contributor.test.ts` seeds users (`seedUser`) and expects email-keyed consents.
- `copyAccount` (privacy) copies email-keyed consents: an operator command, not part of this finding.

## Options
1. Stop matching by email: simplest, but the owner of a proven address loses those rows from the export.
2. Match by email only when auth proves the address (identity or accepted invitation): chosen.
3. Add email verification to password registration: a new flow, migration and mail; a later change if wanted.
