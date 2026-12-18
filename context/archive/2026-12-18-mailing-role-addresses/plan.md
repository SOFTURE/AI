# Plan: mailing-role-addresses

## Approach
- `src/deliverability/address-kind.ts`: the default lists, `getLocalPart`-style split (lower case, `+tag` dropped),
  `isRoleAddress` and `isPlaceholderAddress` (false for a malformed address).
- `verify-address.ts`: `placeholder` after syntax, `role` after disposable; options passed through; findings doc
  updated. Export from `deliverability/index.ts`.

## Phases
1. **Test-first** (`tests/deliverability-verify.test.ts`, new describe blocks): each default role local part is
   `risky`/`role` with its mail server; `info@`, `contact@`, `biuro@` stay `deliverable`; `roleLocalParts` replaces the
   list; `+tag` and upper case match; each default placeholder local part and domain is `undeliverable`/`placeholder`
   with no DNS call; placeholder options; order: syntax before placeholder, no-mail-server and null-mx before role,
   disposable before role, role skips the probe; `isRoleAddress` / `isPlaceholderAddress` true, false and malformed.
2. **Implementation** until green.
3. README and CHANGELOG.

## Done when
- New tests red before, green after; mailing tests, typecheck, ESLint, language gate green; PR CI green and merged.

## Progress
- [x] 1 Tests (36 new cases in `tests/deliverability-verify.test.ts`; the suite failed to load before, the new exports did not exist)
- [x] 2 Implementation (`src/deliverability/address-kind.ts`, `verify-address.ts`; 77 of 77 in the file, 1002 of 1002 mailing tests, typecheck, ESLint and the language gate clean)
- [x] 3 Docs (README "Role and placeholder addresses", CHANGELOG `## Unreleased`)
