# Plan: security-csp-strict-dynamic-option

## Approach
`NonceContentSecurityPolicyOptions.strictDynamic?: boolean` (default `true`), passed through `createCspProxy` (its
options extend that type). `getDefaultDirectives` adds `'strict-dynamic'` only when it is true. README, CHANGELOG,
version 0.2.18.

## Phases
1. **Option, test-first.** `tests/csp.test.ts`: `strictDynamic: false` gives `'self' 'nonce-…' <host>`, with
   `development` adds `'unsafe-eval'`, `true` keeps today's value; a proxy built with it keeps a fresh nonce.

## Done when
- New tests red before, green after; security suite, typecheck, ESLint, language gate, build green; CI green.

## Progress
- [x] 1 Option, test-first (csp.test.ts: 2 new tests failed before the option, 20 of 20 pass after)

## Decisions (auto)
- A boolean option rather than letting `replace` keep the nonce: the smallest change, and the default stays safe.
