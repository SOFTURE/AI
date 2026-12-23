# Implementation review: security-csp-hash-policy

Verdict: approve.

- Nonce path: same output for the same options; the existing 20 nonce and proxy tests pass unchanged. `strictDynamic`
  now only shapes the nonce `script-src`, as before.
- Hash path: hash sources are checked against the CSP3 shape with the digest length per algorithm, so a nonce, a bare
  digest or a source that breaks the header throws; duplicates listed once.
- `getInlineScriptHashes` keeps to Web Crypto and `htmlparser2` (already a dependency); `/csp` stays edge-safe and
  `sideEffects: false` keeps the parser out of a proxy bundle that does not import it.
- Not done, on purpose: the Next cache-handler helper (issue's optional item 3), recorded under Decisions.
