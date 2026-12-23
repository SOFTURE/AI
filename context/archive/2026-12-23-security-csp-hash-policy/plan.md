# Plan: security-csp-hash-policy

## Approach
In `src/csp.ts`, the defaults take the `script-src` sources from the caller, and one internal builder serves both
policies. New `buildHashContentSecurityPolicy({ hashes, development?, reportUri?, directives?, replace? })`:
`script-src 'self' <hashes…>` (+ `'unsafe-eval'` in development), no nonce, no `'strict-dynamic'`; each hash checked
against the CSP3 hash-source shape. New `getInlineScriptHashes(html, algorithm = "sha256")` (async, Web Crypto) in
`src/csp-hashes.ts`, re-exported from `/csp`: every `<script>` without `src` and with non-empty text, parsed with
`htmlparser2`, newlines normalised as the browser does, digest base64, document order, no duplicates.
README section and API table, CHANGELOG with the new version 0.2.19 (patch).

## Phases
1. **Hash policy builder, test-first.** `tests/csp.test.ts`: the hash policy equals the nonce policy except
   `script-src`; development adds `'unsafe-eval'`; bad hash sources throw; `directives`, `replace`, `reportUri` behave
   as for the nonce policy.
2. **Inline script hashes, test-first.** `tests/csp-hashes.test.ts`: known SHA-256 of a fixed script, skips `src`,
   empty scripts, comments and `<textarea>`; raw entities; CRLF; duplicates once; sha384/sha512; a policy built from
   it.
3. **Docs and version.** README, CHANGELOG `## 0.2.19`, package version, description.

## Done when
- New tests red before, green after; security suite, typecheck, ESLint, language gate, build green; CI green.

## Progress
- [x] 1 Hash policy builder, test-first (csp.test.ts: 13 new tests failed before, 33 of 33 pass after)
- [x] 2 Inline script hashes, test-first (csp-hashes.test.ts: 11 of 11 failed before, pass after)
- [x] 3 Docs and version (README section "Prerendered pages", CHANGELOG 0.2.19, package/module/index version,
  lockfile version line only)
- Gates: typecheck green; ESLint on touched files green; language gate green; `vitest run modules/security tests/repo`
  1576 passed (deploy-workflows failed only for the container's missing ssh-keygen, installed).

## Decisions (auto)
- A separate builder rather than an optional `nonce`: a missing nonce in the nonce path stays a thrown bug.
- Proposal 3 (a Next cache-handler helper) left out: Next's cache-handler API differs per version and the app owns
  its handler; the builder and the hashing helper are what every handler needs. Can come as its own issue.
- Data blocks (`application/json`) are hashed too: the issue asks for every inline script, and an extra hash is harmless.
- Version cut in the PR (patch 0.2.19) so the coordinator only dispatches the release.
