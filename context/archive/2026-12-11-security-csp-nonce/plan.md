# Plan: security-csp-nonce

## Approach
New subpath `@softure-ai/security/csp` (Web APIs only, `node` and `workers`):
- `createCspNonce()`: 16 random bytes, base64.
- `buildContentSecurityPolicy({ nonce, isDev, reportUri, directives })`: `default-src 'self'`, `script-src 'self'
  'nonce-…' 'strict-dynamic'` (+ `'unsafe-eval'` when `isDev`), `style-src 'self' 'unsafe-inline'`, `img-src 'self'
  blob: data:`, `font-src 'self' data:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`,
  `frame-ancestors 'none'`, no `form-action`; `report-uri` and `report-to` when `reportUri` is given. `directives`
  adds sources to a directive or replaces it (`{ "connect-src": ["https://api.example.com"] }`, `null` drops one).
  Sources with `;`, `,` or whitespace throw (a header injection is a bug).
- `createCspProxy({ mode, isDev, reportUri, directives, exclude })` → `{ apply(request, response), matcher }`:
  `apply` draws a nonce, writes the policy to the response (`Content-Security-Policy` or `…-Report-Only`, plus
  `Reporting-Endpoints`) and, on a pass-through or rewrite, forwards the request headers `content-security-policy`
  (or `-report-only`) and `x-nonce` through Next's override fields, merged with what another piece forwarded. A
  redirect gets nothing. Static files, `/api/` and prefetches are skipped (`exclude` adds prefixes).
- `getCspNonce(headers)`: the `x-nonce` header for a server component (`getCspNonce(await headers())`), validated.
- `createCspReportHandler(getContext, { bucket, maxBytes, onViolation })` in `@softure-ai/security/server`: client
  key, rate-limit bucket, capped body, both report formats normalized to `CspViolation`; 204, 400, 413, 429.
- `@softure-ai/security/testing`: `findScriptsWithoutNonce(html, nonce)` lists inline `<script>` tags without it.

## Phases
1. **Policy, nonce and proxy piece, test-first.** `csp.test.ts`: defaults; dev adds `'unsafe-eval'`; no nonce in
   `style-src`; no `form-action`; `frame-ancestors 'none'`; directives add, replace, drop; bad source and bad nonce
   throw; Next's `getScriptNonceFromHeader` reads our nonce; `apply` on `NextResponse.next()` gives the same
   override fields as `NextResponse.next({ request: { headers } })`; merge with a forwarded header; rewrite; redirect
   untouched; report-only header names; skipped paths and prefetch; `getCspNonce`.
2. **Report route and testing helper.** `csp-report.test.ts`: legacy and Reporting API bodies, other report types
   ignored, malformed 400, too large 413, rate limit 429, unidentified client 400. `findScriptsWithoutNonce` tests.
3. **Docs and version.** README (section 4 "Content-Security-Policy"), ui README note on `ThemeScript`'s nonce,
   CHANGELOG, exports in package.json, version per the release rule.

## Done when
- New tests pass; security suite, typecheck, ESLint, language gate and build green; CI on the pull request green.

## Progress
- [x] 1 Policy, nonce and proxy piece (e62bef1; csp.test.ts 21 green, incl. Next's own nonce reader and `NextResponse.next` fields)
- [x] 2 Report route and testing helper (90cb6f9; csp-report.test.ts 7, csp-testing.test.ts 4 green)
- [x] 3 Docs and version (953ae98; README section 4, ui README, CHANGELOG under Unreleased: the version is cut with #1728, which also changes the package)
- Gates: typecheck, ESLint, language gate, `npm run build` green; security suite and tests/repo 1444 passed (deploy-workflows needed `ssh-keygen` in the container, installed)

## Decisions (auto)
- After master brought `@softure-ai/security/headers` (#1737): the option is `development` (not `isDev`) and the
  options type `NonceContentSecurityPolicyOptions`, so the two entries read alike without one name meaning two things;
  the README sends a nonce app to `buildSecurityHeaderRoute({ contentSecurityPolicy: false })` for the other headers.
- One change for #1726 and #1729 (same gap).
- Subpath `./csp` rather than `./next`: it imports nothing from Next, like `auth/proxy`.
- No version bump in this change: #1728 changes the same package and is in flight; the last of the two releases.
- `/api/` skipped by default: route handlers answer data, not documents; an app that renders HTML there passes `exclude: []`.
