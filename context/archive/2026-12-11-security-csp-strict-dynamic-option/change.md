---
change_id: security-csp-strict-dynamic-option
title: "security/csp: an option to leave 'strict-dynamic' out, for scripts an edge injects"
status: archived
roadmap_item: null
branch: claude/security-csp-strict-dynamic-option
created: 2026-12-11
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An app behind an edge that injects a script into its HTML (Cloudflare's Web Analytics beacon) can enforce the nonce
policy from `@softure-ai/security/csp` without blocking that script: `strictDynamic: false` keeps `'self'` and the nonce
in `script-src` and lets the hosts the app adds there apply.

## Context
- Under `'strict-dynamic'` CSP3 browsers ignore `'self'` and host sources; a parser-inserted script needs the nonce.
  Cloudflare's automatic Web Analytics injection adds `<script src="https://static.cloudflareinsights.com/beacon.min.js">`
  at the edge, without the per-request nonce, so it is blocked. `replace: ["script-src"]` cannot help: it drops the
  nonce, which only the proxy knows.
- Found while an adopting app moved its panel to the enforced nonce policy.

## Constraints
- Default unchanged (`strictDynamic` true); patch release 0.2.18, dependents pin `^0.2.x`.
- Public text neutral.

## Notes
- frame skipped: one missing option, cause shown above. research inline here: the only code is `getDefaultDirectives`.
- Archived 2026-12-23: `strictDynamic: false` shipped in `@softure-ai/security` 0.2.18 on npm.
