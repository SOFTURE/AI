---
change_id: security-response-headers
title: "One security header set for every response (@softure-ai/security 0.2.15)"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-5bybyk
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
An adopting app sets frame denial, `nosniff`, a referrer policy, HSTS and a Content Security Policy on every response
from one package function, instead of copying the header list into its own `next.config`. Found by an adopting app's
security review: only its OAuth consent page carried any of them.

## Context
`@softure-ai/mcp-access` already sets `frame-ancestors 'none'` and `X-Frame-Options: DENY` for the consent page
(`buildOAuthConsentHeaders`); nothing covers the rest of an app. The same review found `css-what` advisories reported
through `node-html-parser` in the app; this repository closed them for itself with a scoped override
(`security-css-what-8-1-0`) but told no consumer.

## Constraints
- Pure and runtime-free: the set holds on a VPS and on Cloudflare Workers.
- Must not break an OAuth consent that redirects to the client after a form post.

## Notes
- frame skipped: the gap and the expected headers are named by the finding.

## Done
- `@softure-ai/security/headers`: `buildSecurityHeaders`, `buildSecurityHeaderRoute` (0.2.15), README "Security
  headers", CHANGELOG.
- security and seo READMEs, Limitations: the scoped `css-what` override an app adds until `node-html-parser` moves.
