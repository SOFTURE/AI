# Research: security-csp-hash-policy

- `modules/security/src/csp.ts`: `getDefaultDirectives(nonce, development, strictDynamic)` builds the defaults; only
  `script-src` depends on the nonce. `buildContentSecurityPolicy` merges `replace`, `directives`, `reportUri`.
- Hash sources (CSP3): `'sha256-…'`, `'sha384-…'`, `'sha512-…'`, base64 or base64url of the digest (44, 64, 88
  characters with padding).
- Browser rule for an inline script: the digest of the element's child text as UTF-8, after HTML input preprocessing
  (CR LF and lone CR become LF). Script content is raw text: entities are not decoded. Comments and `<textarea>` hide
  `<script>`. An inline script with empty text never runs, so it is never checked.
- `htmlparser2` 12 (already a dependency, used by `readable-text`) keeps script content raw and skips scripts inside
  comments and `<textarea>` (checked with a scratch script). Under `'strict-dynamic'` parser-inserted `<script src>`
  chunks carry neither a nonce nor a hash, so the hash policy cannot use it; `'self'` covers the chunks.
