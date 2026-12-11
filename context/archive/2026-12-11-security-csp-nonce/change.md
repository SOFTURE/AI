---
change_id: security-csp-nonce
title: "security: nonce-based Content-Security-Policy for Next.js apps (issues #1726, #1729)"
status: archived
roadmap_item: null
issue: 1726
branch: claude/project-thread-w9r6as
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
An adopting Next.js 16 app turns on a nonce-based `script-src` (no `'unsafe-inline'`) in report-only mode with a few
lines in `proxy.ts`, watches the violation reports, and switches to enforce. The policy, the per-request nonce, the
request header Next reads to stamp its own scripts, the response header, the reporting endpoint and a test helper
come from `@softure-ai/security`, so no app writes them again.

## Context
- Issues #1726 (proxy helper, report-only mode, report route, testing helper) and #1729 (the same gap, with the
  pitfalls an app hit: no nonce in `style-src`, no `form-action`, `frame-ancestors 'none'` kept for the OAuth
  consent page, `'unsafe-eval'` only in development, the nonce for `ThemeScript` from `@softure-ai/ui`). Labels:
  `security`, `pkg: security`. One change closes both.
- The package's proxy pieces elsewhere (`@softure-ai/auth/proxy`, `@softure-ai/analytics/proxy`) use only Web
  `Request` and `Response` and import nothing from Next, so they chain in one `proxy.ts`.

## Constraints
- Runtimes `node` and `workers`: Web Crypto only, no Node built-ins in the new entry points, no import from Next.
- Static, script-independent headers (`Permissions-Policy`, `X-Content-Type-Options`) stay app config.
- Without the new code nothing changes for an app.
- Public text neutral (SOFTURE/AI is public).

## Notes
- Also closes #1729 (the same gap).
