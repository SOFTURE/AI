# Research: security-response-headers

## Findings
- No package builds general response headers; `mcp-access` builds the consent page's two (`OAUTH_CONSENT_PAGE_HEADERS`).
- Next applies every matching `headers()` entry in order, later entries overriding the same key, so a global
  `/:path*` entry first and a page's own stricter entry after it compose.
- Chrome checks `form-action` against a redirect that follows a form post, so a `'self'`-only `form-action` would
  block an OAuth consent posting to the app and redirecting to the client's callback; left out.
- A framework's hydration data and a theme script are inline, so `script-src` keeps `'unsafe-inline'`; `next dev`
  needs `'unsafe-eval'` (React's call stacks), behind a `development` flag.
- Browsers ignore HSTS over plain HTTP; `includeSubDomains` off by default because a self-hosted domain may serve
  subdomains without HTTPS.
- `css-select` 5 (through `node-html-parser` 9.0.17, the latest) still asks for `css-what` ^6; only 8.1.0 is fixed.
  A library cannot override a transitive range for its consumers, so the consumer adds the scoped override; the
  selectors both packages run are constants or the app's options, never request data.
