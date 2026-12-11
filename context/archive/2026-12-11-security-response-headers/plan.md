# Plan: security-response-headers

## Approach
One phase: a pure `headers.ts` entry point in `@softure-ai/security` with exact-value tests, README, CHANGELOG and a
patch release (0.2.15).

## Decisions (auto)
- D1 A new entry point `./headers`, so `next.config` imports nothing with a database or Node built-ins.
- D2 No `form-action` (OAuth redirects after a form post); `'unsafe-inline'` scripts and styles by default,
  `contentSecurityPolicy: false` for an app with nonces.
- D3 Extra sources are validated as single tokens (no `;`, `,`, whitespace); a bad one throws at config time.
- D4 The `css-what` advice goes to the Limitations of security and seo; no dependency change (a library override does
  not reach consumers).

## Phase 1: header set (test-after)
- Files: `modules/security/src/headers.ts`, `tests/headers.test.ts`, `package.json` (export, workers list, version),
  `module.json`, `src/index.ts` (version), README, CHANGELOG; `modules/seo/README.md`.
- Done when: the defaults and every option have exact-value tests; typecheck, lint, language gate and the security and
  repository tests pass; CI green on the pull request.

## Progress
- [x] Phase 1: `buildSecurityHeaders` / `buildSecurityHeaderRoute`; `vitest run modules/security/tests/headers.test.ts`
  13 passed; `vitest run modules/security tests/repo` all pass except `deploy-workflows.test.ts`, which fails the same
  on master in this container (no `ssh-keygen`); typecheck, eslint, language gate clean.
