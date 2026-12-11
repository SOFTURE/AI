# Research: security-csp-nonce

## Findings
- Next 16.5 (`next/dist/server/app-render/get-script-nonce-from-header.js`) reads the nonce of the **request**
  header `content-security-policy`, or `content-security-policy-report-only` when the first is missing: the first
  `'nonce-…'` source of `script-src`, else of `default-src`, matching `[A-Za-z0-9+/_-]+={0,2}`. With it, Next stamps
  its bootstrap and flight scripts and `next/script`, and the page renders dynamically. So report-only mode works
  with the same request-header path as enforce.
- A proxy forwards request headers with `NextResponse.next({ request: { headers } })`. Under the hood
  (`next/dist/server/web/spec-extension/response.js`, `handleMiddlewareField`) that is the response header
  `x-middleware-next: 1`, one `x-middleware-request-<name>` per header and `x-middleware-override-headers` with the
  comma-joined names of the whole new request header set (headers absent from the list are dropped). A rewrite
  (`x-middleware-rewrite`) takes the same fields. A piece that only uses Web `Response` can write these fields
  itself and merge with a list another piece already wrote, so it chains without importing Next.
- Inline `style` attributes (Radix, the sidebar) need `'unsafe-inline'` in `style-src`; a nonce in `style-src`
  switches `'unsafe-inline'` off, so the style directive carries no nonce.
- `form-action 'self'` breaks the OAuth consent flow of `@softure-ai/mcp-access`: Chrome applies `form-action` to
  the redirect after the consent form, which goes to the client's callback on another origin. No default.
- `@softure-ai/mcp-access` sets `frame-ancestors 'none'` on the consent page through `next.config` headers; a CSP
  header from the proxy for the same path takes its place, so the shared policy keeps `frame-ancestors 'none'`.
- `'strict-dynamic'` lets scripts the nonced ones load (Next's chunks) run; browsers that know it ignore `'self'`
  and host sources in `script-src`, older ones fall back to them.
- Next's dev server (React refresh, error overlay) needs `'unsafe-eval'`; production does not.
- Reports arrive as `application/csp-report` (`report-uri`, one `{ "csp-report": { … } }` with kebab-case keys) or
  `application/reports+json` (Reporting API `report-to`, an array of `{ type: "csp-violation", url, body: { … } }`
  with camelCase keys). `report-to` names a group from the `Reporting-Endpoints` response header; a relative URL
  there is resolved against the document. Sending both keeps browsers without the Reporting API reporting.
- `@softure-ai/ui`'s `ThemeScript` already takes `nonce`; the README does not say where it comes from.
- Prefetch requests (`next-router-prefetch`, `purpose: prefetch`) and static files need no policy; Next's own
  guide skips them in the matcher.

## Decisions (auto)
- Framework-free proxy piece writing Next's request-override fields itself → chains like the auth and analytics
  pieces, no `next` peer dependency (tests compare the fields with `NextResponse.next` so a drift in Next fails a test).
