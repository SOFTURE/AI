# Plan: privacy-verified-email-match

## Approach
Tests first. auth gains `findVerifiedAccountEmail`; the waitlist and privacy contributors call it instead of reading
`users.email`. Account-keyed consents keep matching by `userId`.

## Phases
### Phase 1: the proof in auth, used by both contributors
- auth: `src/server/verified-email.ts` + export from `src/server/index.ts`; test in `tests/verified-email.test.ts`
  (password-only: null; identity with the same email: email; identity with another email: null; accepted invitation:
  email; unknown or malformed id: null). Version 0.2.26 in package.json, module manifest, lockfile; CHANGELOG.
- waitlist: `src/server/privacy.ts` uses it; tests: a password-only account with the address gets no sign-up and
  erasure leaves the sign-up and its consents; an account with a provider identity gets and erases them. auth range
  `^0.2.26` in package.json and module.json; README section 11; CHANGELOG Unreleased.
- privacy: `consents-contributor.ts` uses it; tests the same two ways. auth range `^0.2.26`; README GDPR section;
  CHANGELOG Unreleased.
- Done when: auth, waitlist and privacy tests, typecheck, lint pass.

## Progress
- [x] Phase 1: the proof in auth, used by both contributors — 412326d (new tests fail on the old code, 3 failures; auth, waitlist, privacy suites 942/942; typecheck, lint, language gate green)
